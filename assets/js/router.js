// assets/js/router.js
import { renderHome } from './home.js';
import { renderProfile } from './profile.js';
import { renderScorekeeper } from './scorekeeper.js';
import { renderTeams } from './teams.js';

const routes = {
    '/': {
        view: renderHome,
        title: 'Home | Frame Friends'
    },
    '/profile': {
        view: renderProfile,
        title: 'Profile | Frame Friends'
    },
    '/scorekeeper': {
        view: renderScorekeeper,
        title: 'Scorekeeper | Frame Friends'
    },
    '/live-match': {
        view: '<h1 class="page-title">Live Match</h1><p class="card" id="sse-content">Waiting for updates...</p>',
        title: 'Live Match | Frame Friends'
    },
    '/teams': {
        view: renderTeams,
        title: 'Teams | Frame Friends'
    }
};

function normalizePath(path) {
    if (!path || path === '/') return '/';
    return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

export class Router {
    constructor(rootElementId) {
        this.root = document.getElementById(rootElementId);
        this.currentCleanup = null;

        // Handle Back/Forward buttons
        window.addEventListener('popstate', () => {
            this.handleRoute(window.location.pathname);
        });

        // Intercept link clicks (including clicks on children inside [data-link])
        document.body.addEventListener('click', e => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
                return;
            }
            const link = e.target.closest('[data-link]');
            if (link && link.hasAttribute('href')) {
                e.preventDefault();
                this.navigate(link.getAttribute('href'));
            }
        });
    }

    navigate(path) {
        const normalized = normalizePath(path);
        const current = normalizePath(window.location.pathname);
        if (current !== normalized) {
            window.history.pushState(null, null, normalized);
            this.handleRoute(normalized);
        }
    }

    handleRoute(path) {
        const normalized = normalizePath(path);
        const route = routes[normalized] || {
            view: '<h1 class="page-title">404 - Not Found</h1><p class="card">That page does not exist.</p>',
            title: 'Not Found | Frame Friends'
        };

        document.title = route.title;
        this.updateNav(normalized);

        if (document.startViewTransition) {
            document.startViewTransition(() => this.renderContent(route.view));
        } else {
            this.renderContent(route.view);
        }
    }

    renderContent(content) {
        // Close any open dialogs and release camera streams / pending requests
        if (this.root) {
            this.root.querySelectorAll('dialog[open]').forEach(d => {
                try { d.close(); } catch { /* ignore */ }
            });
        }
        if (typeof this.currentCleanup === 'function') {
            try { this.currentCleanup(); } catch { /* ignore */ }
            this.currentCleanup = null;
        }

        if (typeof content === 'function') {
            this.root.innerHTML = '';
            const node = content();
            if (node && typeof node._cleanup === 'function') {
                this.currentCleanup = node._cleanup;
            }
            this.root.appendChild(node);
        } else {
            this.root.innerHTML = content;
        }
    }

    updateNav(path) {
        document.querySelectorAll('.nav-link').forEach(link => {
            link.classList.toggle('active', normalizePath(link.getAttribute('href')) === path);
        });
    }
}
