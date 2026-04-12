// assets/js/sse.js

class SSEClient {
    constructor(endpoint) {
        this.endpoint = endpoint;
        this.eventSource = null;
        this.lastUpdated = 0;
        this.reconnectTimeout = null;
    }

    connect() {
        if (this.eventSource) {
            this.eventSource.close();
        }

        const url = `${this.endpoint}?since=${this.lastUpdated}`;
        this.eventSource = new EventSource(url);

        this.eventSource.onopen = () => {
            console.log('SSE Connection Opened.');
            if (this.reconnectTimeout) {
                clearTimeout(this.reconnectTimeout);
                this.reconnectTimeout = null;
            }
        };

        this.eventSource.addEventListener('games_update', (e) => {
            try {
                const data = JSON.parse(e.data);
                console.log('Live update received:', data);
                
                // Update our last known timestamp
                if (data.last_updated && data.last_updated > this.lastUpdated) {
                    this.lastUpdated = data.last_updated;
                }

                // Dispatch a custom DOM event so the frontend components can update UI
                const event = new CustomEvent('liveMatchUpdate', { detail: data });
                document.dispatchEvent(event);

            } catch (err) {
                console.error('Error parsing SSE data:', err);
            }
        });

        this.eventSource.onerror = (e) => {
            console.log('SSE Connection Error, attempting to reconnect...');
            this.eventSource.close();
            // Exponential backoff or simple fixed timeout
            this.reconnectTimeout = setTimeout(() => this.connect(), 3000);
        };
    }
    
    disconnect() {
        if (this.eventSource) {
            this.eventSource.close();
            console.log('SSE Connection Closed manually.');
        }
    }
}

export const sseClient = new SSEClient('/api/stream.php');
