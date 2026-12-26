import axios from 'axios';

// Base URL and API key are overridable at build time via Vite env vars
// (VITE_API_BASE_URL / VITE_API_KEY). The defaults target production and use the
// same public x-api-key gate the mobile app and marketing site ship with, so the
// dashboard works out of the box after a build.
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.velocouriersvc.com/api/v1';

// The x-api-key gate value. Injected at build time via VITE_API_KEY so the real
// key is never committed to source. The deploy build must set VITE_API_KEY to the
// backend's API_KEY value.
const API_KEY = import.meta.env.VITE_API_KEY || '';
const client = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'x-api-key': API_KEY,
    'Content-Type': 'application/json',
  },
});




// Helper to extract error messages from axios response
export const getErrorMessage = (error) => {
  const data = error.response?.data;
  if (data) {
    if (typeof data === 'string') return data;
    if (data.message) return data.message;
    if (data.error) return data.error;
    if (typeof data === 'object') return JSON.stringify(data);
  }
  return error.message || "An unexpected error occurred";
};

/**
 * The signed session issued at login. A phone number is not a secret, so it
 * cannot be what proves who an admin is; this is. Kept in the same place the
 * phone is so that logging out clears both.
 */
export const SESSION_TOKEN_KEY = 'admin_session_token';

export const setSessionToken = (token) => {
  if (token) localStorage.setItem(SESSION_TOKEN_KEY, token);
  else localStorage.removeItem(SESSION_TOKEN_KEY);
};

export const getSessionToken = () => localStorage.getItem(SESSION_TOKEN_KEY);

// Interceptor to add the session token, the user's phone and location scope
client.interceptors.request.use((config) => {
  const token = getSessionToken();
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }

  // Still sent while the backend accepts both. It is the fallback, not the
  // credential, and the backend stops honouring it on privileged routes once
  // REQUIRE_TOKEN_FOR_ADMIN is switched on.
  const phone = localStorage.getItem('admin_phone');
  if (phone) {
    config.headers['x-user-phone'] = phone;
  }

  const countryScope = localStorage.getItem('v_country_scope');
  const cityScope = localStorage.getItem('v_city_scope');

  if (countryScope && countryScope !== 'All') {
    config.headers['x-country-scope'] = countryScope;
  }
  if (cityScope && cityScope !== 'All') {
    config.headers['x-city-scope'] = cityScope;
  }

  return config;
});

/**
 * A session that is no longer accepted must not look like a broken page. The
 * backend answers `session_token_required` when an admin route is reached
 * without a signed session, which happens to anyone still holding a
 * pre-token login; clear it and send them back to sign in.
 */
client.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401 && error.response.data?.code === 'session_token_required') {
      setSessionToken(null);
      localStorage.removeItem('admin_phone');
      if (typeof window !== 'undefined' && !window.location.pathname.includes('login')) {
        window.location.assign('/login');
      }
    }
    return Promise.reject(error);
  },
);

export const base44 = {
  auth: {
    async requestOtp(phoneNumber) {
      const response = await client.post('/auth/request-otp', { phoneNumber });
      return response.data;
    },
    async verifyOtp(phoneNumber, code) {
      const response = await client.post('/auth/verify-otp', { phoneNumber, code });
      setSessionToken(response.data?.token);
      return response.data;
    },
    async loginWithPassword(email, password) {
      const response = await client.post('/auth/login', { email, password });
      setSessionToken(response.data?.token);
      return response.data; // { token, user: { id, phoneNumber, email, roles, ... } }
    },
    async changePassword(currentPassword, newPassword) {
      const response = await client.post('/auth/password', { currentPassword, newPassword });
      return response.data;
    },
    async me() {
      const response = await client.get('/auth/me');
      return response.data;
    },
    async logout() {
      localStorage.removeItem('admin_phone');
      setSessionToken(null);
      return true;
    },
  },
  entities: {
    // The public shop at shopvelodash.com: orders, catalogue and the
    // "Sell with VeloDash" applications.
    Shop: {
      /**
       * Re-read the connected Shopify store and re-price everything in it.
       * Slow by design: Zendrop rate limits a sustained run, so a full pass
       * over the store takes several minutes and the call is given room.
       */
      async syncStore(params = {}) {
        const response = await client.post('/admin/shop/sync/store', null, { params, timeout: 900000 });
        return response.data;
      },
      async status() {
        const response = await client.get('/admin/shop/status');
        return response.data;
      },
      /**
       * Re-read the stored catalogue through the name and category rules.
       * A dry run by default: pass true to write. Given room because it walks
       * every active product.
       */
      async tidyCatalogue(apply = false) {
        const response = await client.post('/admin/shop/catalogue/tidy', { apply }, { timeout: 300000 });
        return response.data;
      },
      /**
       * Whether the shop is still serving its own product photos. Fetches one
       * real picture, so it reflects the live server, not the code.
       */
      async imageProxy() {
        const response = await client.get('/admin/shop/images');
        return response.data;
      },
      /** What the storefront sitemap currently holds, and where it is served. */
      async sitemap() {
        const response = await client.get('/admin/shop/sitemap');
        return response.data;
      },
      /**
       * Drop the cached sitemap and build it again. Needed after an import or
       * a reprice: crawlers are served a cached file, so new products would
       * otherwise wait out the cache before being advertised.
       */
      async rebuildSitemap() {
        const response = await client.post('/admin/shop/sitemap/rebuild');
        return response.data;
      },
      /** The Google Shopping feed: how many rows, and where it is served. */
      async feed() {
        const response = await client.get('/admin/shop/feed');
        return response.data;
      },
      async rebuildFeed() {
        const response = await client.post('/admin/shop/feed/rebuild');
        return response.data;
      },
      /** Abandoned baskets, and whether the nudge email is switched on. */
      async basketRecovery() {
        const response = await client.get('/admin/shop/basket-recovery');
        return response.data;
      },
      async setBasketRecovery(data) {
        const response = await client.put('/admin/shop/basket-recovery', data);
        return response.data;
      },
      /** Sweep now rather than waiting for the next quarter hour tick. */
      async runBasketRecovery() {
        const response = await client.post('/admin/shop/basket-recovery/run', null, { timeout: 120000 });
        return response.data;
      },
      /** The first order discount, and the list it has built. */
      async welcomeOffer() {
        const response = await client.get('/admin/shop/welcome-offer');
        return response.data;
      },
      async setWelcomeOffer(data) {
        const response = await client.put('/admin/shop/welcome-offer', data);
        return response.data;
      },
      async orderSummary() {
        const response = await client.get('/admin/shop/orders/summary');
        return response.data;
      },
      async orders(params = {}) {
        const response = await client.get('/admin/shop/orders', { params });
        return response.data;
      },
      async updateOrder(id, data) {
        const response = await client.patch(`/admin/shop/orders/${id}`, data);
        return response.data;
      },
      async products(params = {}) {
        const response = await client.get('/admin/shop/products', { params });
        return response.data;
      },
      async updateProduct(id, data) {
        const response = await client.patch(`/admin/shop/products/${id}`, data);
        return response.data;
      },
      async applications(params = {}) {
        const response = await client.get('/admin/shop/merchant-applications', { params });
        return response.data;
      },
      async updateApplication(id, data) {
        const response = await client.patch(`/admin/shop/merchant-applications/${id}`, data);
        return response.data;
      },
      /** The duty and card-fee rates every shelf price is built on. */
      async pricingPolicy() {
        const response = await client.get('/admin/shop/pricing-policy');
        return response.data;
      },
      /**
       * Recompute every stored price from what is already on the rows. No
       * upstream calls, so it is quick, and it is the only thing that makes
       * a changed rate reach the shop.
       */
      async reprice() {
        const response = await client.post('/admin/shop/reprice', null, { timeout: 300000 });
        return response.data;
      },

      // Putting a catalogue product into the Shopify store. Zendrop will only
      // fulfil what the store carries, so this is what turns a row we cannot
      // ship into one we can.
      async pushProduct(id) {
        const response = await client.post(`/admin/shop/products/${id}/push`, {}, { timeout: 180000 });
        return response.data;
      },
      /** Starts in the background and answers at once; watch status() for progress. */
      async pushUnsellable(params = {}) {
        const response = await client.post('/admin/shop/push-unsellable', {}, { params });
        return response.data;
      },

      // Fulfilment. Zendrop has no create-order call, so a paid order only
      // reaches the supplier by being written into Shopify first. Each hop is
      // its own request so a stuck order can be nudged one step at a time.
      async fulfillmentStatus() {
        const response = await client.get('/admin/shop/fulfillment/status');
        return response.data;
      },
      async pushOrder(id) {
        const response = await client.post(`/admin/shop/orders/${id}/push`);
        return response.data;
      },
      async linkOrder(id) {
        const response = await client.post(`/admin/shop/orders/${id}/link`);
        return response.data;
      },
      /** confirm: false prices it and charges nothing. confirm: true spends money. */
      async fulfillOrder(id, body = {}) {
        const response = await client.post(`/admin/shop/orders/${id}/fulfill`, body, { timeout: 120000 });
        return response.data;
      },
      async refreshOrder(id) {
        const response = await client.post(`/admin/shop/orders/${id}/refresh`);
        return response.data;
      },
      async tracking(number) {
        const response = await client.get('/admin/shop/fulfillment/tracking', { params: { number } });
        return response.data;
      },
    },
    Driver: {
      async list() {
        const response = await client.get('/admin/drivers');
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/drivers', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/drivers/${id}`, data);
        return response.data;
      },
      async verify(id, action, rejectionReason) {
        const response = await client.post(`/admin/drivers/${id}/verify`, {
          action,
          rejection_reason: rejectionReason,
        });
        return response.data;
      },
      async listFlagged() {
        const response = await client.get('/admin/drivers/flagged');
        return response.data.drivers;
      },
      async flag(userId, reason) {
        const response = await client.post(`/admin/drivers/${userId}/flag`, { reason });
        return response.data;
      },
      async clearFlag(userId) {
        const response = await client.post(`/admin/drivers/${userId}/clear-flag`);
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/admin/drivers/${id}`);
        return response.status === 204;
      },
    },
    Rider: {
      async list() {
        const response = await client.get('/admin/users'); // Mapping riders to users for now
        return response.data;
      },
    },
    Merchant: {
      async list() {
        const response = await client.get('/admin/merchants');
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/merchants', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/merchants/${id}`, data);
        return response.data;
      },
      async syncAll() {
        const response = await client.post("/admin/merchants/sync");
        return response.data;
      },
      async updateProfile(id, data) {
        const response = await client.patch(`/admin/merchants/${id}/profile`, data);
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/admin/merchants/${id}`);
        return response.status === 204;
      },
    },
    Product: {
      async list(params = {}) {
        const response = await client.get('/admin/products', { params });
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/products', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/products/${id}`, data);
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/admin/products/${id}`);
        return response.status === 200;
      },
    },
    ProductCategory: {
      async list(type) {
        const response = await client.get('/admin/product-categories', { params: { type } });
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/product-categories', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/product-categories/${id}`, data);
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/admin/product-categories/${id}`);
        return response.status === 204;
      },
    },
    Order: {
      async list() {
        const response = await client.get('/admin/rides');
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/rides/${id}`, data);
        return response.data;
      },
    },
    Zone: {
      async list() {
        const response = await client.get('/admin/zones');
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/zones', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.put(`/admin/zones/${id}`, data);
        return response.data;
      },
      async patch(id, data) {
        const response = await client.patch(`/admin/zones/${id}`, data);
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/admin/zones/${id}`);
        return response.status === 204;
      },
    },
    Surge: {
      async updateGlobal(data) {
        const response = await client.post('/admin/surge/global', data);
        return response.data;
      },
    },
    // Concierge pickup: orders from stores we buy from rather than stores
    // that sell through us. The desk buys the order, logs what the store gave
    // us, then releases the job to drivers once it is packed.
    /**
     * Stripe Identity. Billed per verification (a document check plus an
     * ID-number check), so this is a spend control, not a preference.
     */
    Identity: {
      /** Current switch plus what it has cost this month and last. */
      async get() {
        const response = await client.get('/admin/identity');
        return response.data;
      },
      /** Turn it on or off, choose the roles, set the daily ceiling. */
      async set(data) {
        const response = await client.put('/admin/identity', data);
        return response.data;
      },
    },

    Concierge: {
      async queue() {
        const response = await client.get('/admin/concierge/queue');
        return response.data;
      },
      async markOrdered(id, data) {
        const response = await client.post(`/admin/concierge/orders/${id}/ordered`, data);
        return response.data;
      },
      /**
       * Correct the pickup facts after the order was placed. Same fields,
       * no status change: a mistyped confirmation number sends a driver away
       * with nothing, and the only other repair was a database write.
       */
      async updatePickupDetails(id, data) {
        const response = await client.patch(`/admin/concierge/orders/${id}/details`, data);
        return response.data;
      },
      /**
       * Concierge orders in any state. The two queue columns only hold the
       * two the desk acts on, so everything released vanishes off the screen.
       */
      async orders(params) {
        const response = await client.get('/admin/concierge/orders', { params });
        return response.data;
      },
      /** The desk's own note on an order. Never shown to the customer. */
      async setStaffNote(id, note) {
        const response = await client.post(`/admin/concierge/orders/${id}/note`, { note });
        return response.data;
      },
      /** The store was out of something: give back part of the money. */
      async refundPart(id, amount, reason) {
        const response = await client.post(`/admin/concierge/orders/${id}/refund-part`, {
          amount, reason,
        });
        return response.data;
      },
      /**
       * Make every already-imported shelf browsable. Catalogues brought in
       * before imports registered their own left no category rows behind,
       * so the grocery screen resolved to nothing. Safe to press twice.
       */
      async registerShelves() {
        const response = await client.post('/admin/concierge/register-shelves');
        return response.data;
      },
      /**
       * A chain's mark. Saving it also carries it to that chain's shops, so
       * there is no second step that somebody forgets.
       */
      async setChainLogo(slug, logoUrl) {
        const response = await client.put(`/admin/concierge/chains/${slug}/logo`, { logoUrl });
        return response.data;
      },
      /**
       * The patches a driver works, which decide which shops a shopper is
       * shown. Editable because the postal prefix is not a map: greater
       * Orlando is 327xx and 328xx, and the two halves had no way to be
       * named as one place.
       */
      async serviceAreas() {
        const response = await client.get('/admin/concierge/service-areas');
        return response.data;
      },
      async setServiceAreas(areas) {
        const response = await client.put('/admin/concierge/service-areas', { areas });
        return response.data;
      },
      /**
       * The picture library. One photo keyed by the item's own name, so a
       * bunch of bananas looks the same in every branch that sells it.
       */
      async itemImages() {
        const response = await client.get('/admin/concierge/item-images');
        return response.data;
      },
      /** Save or clear one picture. chainSlug null means every chain. */
      async setItemImage(chainSlug, item, url) {
        const response = await client.put('/admin/concierge/item-images', {
          chainSlug, item, url,
        });
        return response.data;
      },
      /**
       * Read the pictures already on the shelves into the library. Pass true
       * to file them under every chain rather than the one they came from.
       */
      async harvestItemImages(everyChain) {
        const response = await client.post('/admin/concierge/harvest-item-images', {
          everyChain: !!everyChain,
        });
        return response.data;
      },
      /**
       * Fill in the items already on a shelf with nothing to show. Only
       * touches blanks, so a photo somebody set by hand is never replaced.
       */
      async applyItemImages() {
        const response = await client.post('/admin/concierge/apply-item-images');
        return response.data;
      },
      /** One storefront's own sign, which beats its chain's. */
      async setStoreLogo(id, logoUrl) {
        const response = await client.put(`/admin/concierge/stores/${id}/logo`, { logoUrl });
        return response.data;
      },
      /** Stop a storefront offering windows, or let it start again. */
      async pauseStore(id, until, reason) {
        const response = await client.post(`/admin/concierge/stores/${id}/pause`, { until, reason });
        return response.data;
      },
      /** Tell the store the driver is in the bay. Only we can: it is our order. */
      async checkIn(id) {
        const response = await client.post(`/admin/concierge/orders/${id}/checked-in`);
        return response.data;
      },
      /** Confirm a large first order is real before we spend our own money. */
      async verifyCustomer(id, method) {
        const response = await client.post(`/admin/concierge/orders/${id}/verify`, { method });
        return response.data;
      },
      /** The logins we rotate through for a chain, least used first. */
      async accounts(chainSlug) {
        const response = await client.get('/admin/concierge/accounts', {
          params: chainSlug ? { chainSlug } : undefined,
        });
        return response.data;
      },
      async addAccount(data) {
        const response = await client.post('/admin/concierge/accounts', data);
        return response.data;
      },
      /** Count a use, which moves it down the rotation. */
      async useAccount(id) {
        const response = await client.post(`/admin/concierge/accounts/${id}/use`);
        return response.data;
      },
      async setAccountActive(id, isActive, reason) {
        const response = await client.post(`/admin/concierge/accounts/${id}/active`, {
          isActive, reason,
        });
        return response.data;
      },
      /** Nobody took the job: widen the search and raise the driver's pay. */
      async boostDispatch(id, amount) {
        const response = await client.post(`/admin/concierge/orders/${id}/boost`, { amount });
        return response.data;
      },
      async markReady(id) {
        const response = await client.post(`/admin/concierge/orders/${id}/ready`);
        return response.data;
      },
      /** Where the store writes to us. Ours, never the customer's. */
      async setContact(data) {
        const response = await client.put('/admin/concierge/contact', data);
        return response.data;
      },
      async importCatalogue(payload) {
        const response = await client.post('/admin/concierge/import', payload);
        return response.data;
      },
      /** The chains we can buy from, with their tier and pickup support. */
      async chains() {
        const response = await client.get('/admin/concierge/chains');
        return response.data;
      },
      /**
       * Create the storefront a catalogue imports into, one per chain per
       * zip. Calling it twice returns the store that already exists.
       */
      async provisionStore(data) {
        const response = await client.post('/admin/concierge/stores', data);
        return response.data;
      },
      /**
       * Standing Apify feeds. Each one carries the webhook URL to paste into
       * an actor's integrations tab, secret included, so it is shown once in
       * the dashboard and never stored anywhere else.
       */
      async feeds() {
        const response = await client.get('/admin/concierge/feeds');
        return response.data;
      },
      async createFeed(data) {
        const response = await client.post('/admin/concierge/feeds', data);
        return response.data;
      },
      async updateFeed(id, data) {
        const response = await client.patch(`/admin/concierge/feeds/${id}`, data);
        return response.data;
      },
      async removeFeed(id) {
        const response = await client.delete(`/admin/concierge/feeds/${id}`);
        return response.data;
      },
      async rotateFeed(id) {
        const response = await client.post(`/admin/concierge/feeds/${id}/rotate`);
        return response.data;
      },
    },
    // Seasonal themes and maintenance mode for the storefront and the app.
    // One read returns the global settings, every season, whichever season is
    // live right now, and the valid values for each dropdown.
    Appearance: {
      async get() {
        const response = await client.get('/admin/appearance');
        return response.data;
      },
      async update(data) {
        const response = await client.put('/admin/appearance', data);
        return response.data;
      },
      async createSeason(data) {
        const response = await client.post('/admin/appearance/seasons', data);
        return response.data;
      },
      async updateSeason(id, data) {
        const response = await client.put(`/admin/appearance/seasons/${id}`, data);
        return response.data;
      },
      async deleteSeason(id) {
        const response = await client.delete(`/admin/appearance/seasons/${id}`);
        return response.data;
      },
      async seedDefaults() {
        const response = await client.post('/admin/appearance/seed');
        return response.data;
      },
    },
    PlatformSettings: {
      async list() {
        const response = await client.get('/admin/settings');
        return response.data;
      },
      async create(data) {
        // usually settings are created per country
        const response = await client.post('/admin/settings', data);
        return response.data;
      },
      async update(country, data) {
        const response = await client.put(`/admin/settings/${country}`, data);
        return response.data;
      },
    },
    VehiclePricing: {
      async list(country) {
        const params = country ? { country } : {};
        const response = await client.get('/admin/vehicle-pricing', { params });
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/vehicle-pricing/${id}`, data);
        return response.data;
      },
    },
    PlatformWithdrawal: {
      async list() {
        const response = await client.get('/admin/withdrawals');
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/withdrawals', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/withdrawals/${id}`, data);
        return response.data;
      },
    },
    Waitlist: {
      async list() {
        const response = await client.get('/waitlist/entries');
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/waitlist/entries/${id}`);
        return response.status === 204;
      },
      async addCountry(data) {
        const response = await client.post('/waitlist/countries', data);
        return response.data;
      },
      async updateCountry(id, data) {
        const response = await client.patch(`/waitlist/countries/${id}`, data);
        return response.data;
      },
      async deleteCountry(id) {
        const response = await client.delete(`/waitlist/countries/${id}`);
        return response.status === 204;
      },
      async getCountries(all = false) {
        const response = await client.get('/waitlist/countries', { params: { all } });
        const data = response.data;
        return Array.isArray(data) ? data : (data?.countries || []);
      }
    },
    Staff: {
      async list() {
        const response = await client.get('/admin/staff');
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/staff', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/staff/${id}`, data);
        return response.data;
      },
    },
    Category: {
      async list() {
        const response = await client.get('/admin/categories');
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/categories', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/categories/${id}`, data);
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/admin/categories/${id}`);
        return response.status === 204;
      },
    },
    AuditLog: {
      async list(sort = '-created_date', limit = 100) {
        const response = await client.get('/admin/audit-logs', { params: { sort, limit } });
        return response.data;
      },
      async clear() {
        const response = await client.delete('/admin/audit-logs');
        return response.status === 204;
      },
    },
    Simulate: {
      async createRide(data) {
        const response = await client.post('/admin/simulate/ride', data);
        return response.data;
      },
      async advanceRide(rideId) {
        const response = await client.patch(`/admin/simulate/ride/${rideId}/advance`);
        return response.data;
      },
    },
    Users: {
      async list() {
        const response = await client.get('/admin/users');
        return response.data;
      },
      async updateRoles(id, roles) {
        const response = await client.put(`/admin/users/${id}/roles`, { roles });
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/users/${id}`, data);
        return response.data;
      },
    },
    Drivers: {
      async list() {
        const response = await client.get('/admin/drivers');
        return response.data;
      },
    },
    Finance: {
      async listWallets(params = {}) {
        const response = await client.get('/admin/wallets', { params });
        return response.data;
      },
      async getTransactions(userId, params = {}) {
        const response = await client.get(`/admin/wallets/${userId}/transactions`, { params });
        return response.data;
      },
      async listAllTransactions(params = {}) {
        const response = await client.get('/admin/transactions', { params });
        return response.data;
      },
      async listGatewayPayments(params = {}) {
        const response = await client.get('/admin/payments', { params });
        return response.data;
      },
      async reverifyPayment(id) {
        const response = await client.post(`/admin/payments/${id}/reverify`);
        return response.data;
      },
      async refundPaymentToWallet(id) {
        const response = await client.post(`/admin/payments/${id}/refund-to-wallet`);
        return response.data;
      },
      async creditWallet(userId, data) {
        const response = await client.post(`/admin/users/${userId}/credit-wallet`, data);
        return response.data;
      },
      async debitWallet(userId, data) {
        const response = await client.post(`/admin/users/${userId}/debit-wallet`, data);
        return response.data;
      },
      async listPayouts(params = {}) {
        const response = await client.get('/admin/payouts', { params });
        return response.data;
      },
      async approvePayout(id) {
        const response = await client.patch(`/admin/payouts/${id}/approve`);
        return response.data;
      },
      async rejectPayout(id, reason = '') {
        const response = await client.patch(`/admin/payouts/${id}/reject`, { reason });
        return response.data;
      },
    },
    Dashboard: {
      async getStats() {
        const response = await client.get('/admin/dashboard');
        return response.data;
      },
      async getReport(params = {}) {
        const response = await client.get('/admin/reports/revenue', { params });
        return response.data;
      },
      async getFinancialOverview(params = {}) {
        const response = await client.get('/admin/reports/financial-overview', { params });
        return response.data;
      },
    },
    Service: {
      async listProviders(params = {}) {
        const response = await client.get('/admin/services/providers', { params });
        return response.data;
      },
      async listBookings(params = {}) {
        const response = await client.get('/admin/services/bookings', { params });
        return response.data;
      },
      async getStats() {
        const response = await client.get('/admin/services/stats');
        return response.data;
      },
      async approveProvider(id) {
        const response = await client.patch(`/admin/services/providers/${id}/approve`);
        return response.data;
      },
    },
    Upload: {
      async uploadFile(file, category, phoneNumber) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('category', category);
        if (phoneNumber) {
          formData.append('phoneNumber', phoneNumber);
        }
        const response = await client.post('/uploads', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        });
        return response.data;
      },
    },
    Promo: {
      async list() {
        const response = await client.get('/admin/promos');
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/promos', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/promos/${id}`, data);
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/admin/promos/${id}`);
        return response.status === 204;
      },
    },
    Banner: {
      async list() {
        const response = await client.get('/admin/banners');
        return response.data;
      },
      async create(data) {
        const response = await client.post('/admin/banners', data);
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/banners/${id}`, data);
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/admin/banners/${id}`);
        return response.status === 204;
      },
    },
    Notification: {
      async list(sort = '-created_at', limit = 100) {
        const response = await client.get('/admin/notifications', { params: { sort, limit } });
        return response.data;
      },
      async broadcast(data) {
        const response = await client.post('/admin/broadcast-notification', data);
        return response.data;
      },
      async sendPrivate(userId, data) {
        const response = await client.post('/admin/notifications/private', { userId, ...data });
        return response.data;
      },
      async delete(id) {
        const response = await client.delete(`/admin/notifications/${id}`);
        return response.status === 204;
      },
    },
    SupportTicket: {
      async list(sort = '-created_date', limit = 200) {
        const response = await client.get('/admin/support-tickets', { params: { sort, limit } });
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/support-tickets/${id}`, data);
        return response.data;
      },
      async getMessages(id) {
        const response = await client.get(`/admin/support-tickets/${id}/messages`);
        return response.data.messages;
      },
      async respond(id, message) {
        const response = await client.post(`/admin/support-tickets/${id}/messages`, { message });
        return response.data;
      },
    },
    Reports: {
      async exportOrders(filters = {}) {
        const response = await client.get('/admin/export-orders', { params: filters });
        return response.data;
      },
    },
    Settings: {
      async list() {
        const response = await client.get('/admin/platform-settings');
        return response.data;
      },
      async update(id, data) {
        const response = await client.patch(`/admin/platform-settings/${id}`, data);
        return response.data;
      },
    },
    Referral: {
      async getStats() {
        const response = await client.get('/admin/referrals/stats');
        return response.data;
      },
      async list(limit = 100) {
        const response = await client.get('/admin/referrals', { params: { limit } });
        return response.data;
      },
      async getCode(userId) {
        const response = await client.get(`/admin/referrals/code/${userId}`);
        return response.data;
      },
      async updateStatus(id, status) {
        const response = await client.patch(`/admin/referrals/${id}`, { status });
        return response.data;
      },
    },
    Broadcast: {
      async list() {
        const response = await client.get('/admin/broadcasts');
        return response.data;
      },
    },
    Leaderboard: {
      async get(type, country) {
        const response = await client.get('/admin/leaderboard', { params: { type, country } });
        return response.data;
      },
    },
    Supabase: {
      async getSupabaseStats() {
        const response = await client.get('/admin/supabase/stats');
        return response.data;
      },
      async getSupabaseConfig() {
        const response = await client.get('/admin/supabase/config');
        return response.data;
      },
      async listTables() {
        const response = await client.get('/admin/supabase/tables');
        return response.data;
      },
      async getTableData(tableName, params = {}) {
        const response = await client.get(`/admin/supabase/tables/${tableName}`, { params });
        return response.data;
      },
      async syncRecord(tableName, recordId) {
        // Placeholder for future migration logic
        const response = await client.post(`/admin/supabase/tables/${tableName}/${recordId}/sync`);
        return response.data;
      },
    },
  },
  // Live analytics map data.
  map: {
    async live() {
      const response = await client.get('/admin/map/live');
      return response.data;
    },
    async merchants() {
      const response = await client.get('/admin/map/merchants');
      return response.data;
    },
    async users() {
      const response = await client.get('/admin/map/users');
      return response.data;
    },
  },
  Setup: {
    async createAdmin(data) {
      const response = await client.post('/setup/create-admin', data);
      return response.data;
    },
  },
};
