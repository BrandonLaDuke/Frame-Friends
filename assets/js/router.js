// assets/js/router.js
import { renderScorekeeper } from './scorekeeper.js';

const routes = {
    '/': '<h2>Welcome to Frame Friends</h2><p class="card">Your mobile-first bowling companion.</p>',
    '/scorekeeper': renderScorekeeper,
    '/live-match': '<h2>Live Match</h2><p class="card" id="sse-content">Waiting for updates...</p>',
    '/teams': '<h2>Teams</h2><p class="card">Manage your teams here.</p>'
};

export class Router {
    constructor(rootElementId) {
        this.root = document.getElementById(rootElementId);
        
        // Handle Back/Forward buttons
        window.addEventListener('popstate', () => {
            this.handleRoute(window.location.pathname);
        });

        // Intercept link clicks
        document.body.addEventListener('click', e => {
            if (e.target.matches('[data-link]')) {
                e.preventDefault();
                this.navigate(e.target.getAttribute('href'));
            }
        });
    }

    navigate(path) {
        if (window.location.pathname !== path) {
            window.history.pushState(null, null, path);
            this.handleRoute(path);
        }
    }

    handleRoute(path) {
        const content = routes[path] || '<h2>404 - Not Found</h2>';
        
        this.updateNav(path);

        // Use CSS View-Transitions API if supported
        if (document.startViewTransition) {
            document.startViewTransition(() => this.renderContent(content));
        } else {
            this.renderContent(content);
        }
    }

    renderContent(content) {
        if (typeof content === 'function') {
            this.root.innerHTML = '';
            this.root.appendChild(content());
        } else {
            this.root.innerHTML = content;
        }
    }

    updateNav(path) {
        document.querySelectorAll('.nav-link').forEach(link => {
            link.classList.toggle('active', link.getAttribute('href') === path);
        });
    }
}
