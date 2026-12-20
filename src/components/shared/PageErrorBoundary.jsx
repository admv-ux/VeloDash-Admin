import { Component } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Keep one broken page from taking the whole dashboard with it.
 *
 * React unmounts the entire tree when a render throws, so a single undefined
 * name in one card turned the admin into a blank white screen with nothing
 * on it: no navigation, no error, no way back. That is what happened when a
 * concierge storefront was created and the storefront list tried to style a
 * tier badge with a constant that lived in another file.
 *
 * Wrapping the routed page means the sidebar survives, the operator can see
 * that something broke and on which page, and they can get to the rest of
 * the admin without reloading. The error itself still reaches the console,
 * because the point is to keep the dashboard usable, not to hide the bug.
 */
export default class PageErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        console.error('Admin page crashed:', error, info?.componentStack);
    }

    componentDidUpdate(prevProps) {
        // A new page means a fresh start. Without this, navigating away from
        // a broken page leaves the error screen in place on every route.
        if (prevProps.pageKey !== this.props.pageKey && this.state.error) {
            this.setState({ error: null });
        }
    }

    render() {
        if (!this.state.error) return this.props.children;

        return (
            <div className="flex min-h-[60vh] items-center justify-center p-6">
                <div className="max-w-lg rounded-lg border border-red-200 bg-red-50 p-6 text-center dark:border-red-900 dark:bg-red-950">
                    <AlertTriangle className="mx-auto h-8 w-8 text-red-600" />
                    <p className="mt-3 text-lg font-semibold text-red-900 dark:text-red-200">
                        This page could not be shown
                    </p>
                    <p className="mt-2 text-sm text-red-800 dark:text-red-300">
                        Something on it failed to render. The rest of the admin still
                        works, so you can carry on from the menu.
                    </p>
                    <p className="mt-3 break-words rounded bg-white/70 p-2 text-left font-mono text-xs text-red-900 dark:bg-black/30 dark:text-red-200">
                        {String(this.state.error?.message || this.state.error)}
                    </p>
                    <Button
                        className="mt-4"
                        variant="outline"
                        onClick={() => this.setState({ error: null })}
                    >
                        <RotateCw className="mr-2 h-4 w-4" />
                        Try again
                    </Button>
                </div>
            </div>
        );
    }
}
