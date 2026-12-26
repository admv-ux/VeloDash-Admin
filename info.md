# Signing in to the dashboard

https://admin.velocouriersvc.com/login

Use that, over HTTPS, on the domain.

This file used to list two seeded admin phone numbers and
`http://162.35.106.11:8080/login`. Both were removed on 26 December 2026.

The phone numbers were here from when a phone number in a header was enough to
be treated as an admin. That hole was closed on 14 December 2026: the API now
requires a session token and the admin gate is on. Publishing which accounts
hold the admin role still gives an attacker the first half of the problem for
free, and the dashboard can be reached without it, so it is gone.

The direct-IP URL is worse, and as of 26 December 2026 it still answers. It is
plain HTTP, so an admin password typed there crosses the network in the clear,
and being an IP it skips the domain's certificate entirely. Nobody should be
given that address. Whether the port itself should stay open is a question for
whoever owns the cluster.
