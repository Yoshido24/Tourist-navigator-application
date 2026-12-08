/**
 * Location Pinning Module
 * Allows admins to manually pin booking locations on a map
 * Displays longitude/latitude and stores coordinates in database
 */

class BookingLocationPinner {
  constructor() {
    this.currentBooking = null;
    this.mapInstance = null;
    this.markerInstance = null;
    this.modal = null;
    this.isOpen = false;
  }

  /**
   * Initialize the location pinning modal
   */
  async init() {
    // Create modal HTML
    const modalHtml = `
      <div id="booking-location-modal" class="modal" hidden>
        <div class="modal-content">
          <div class="modal-header">
            <h2>Pin Booking Location</h2>
            <button type="button" class="modal-close" id="location-modal-close">×</button>
          </div>
          <div class="modal-body">
            <div id="booking-location-map" style="width: 100%; height: 400px; border: 1px solid #ddd; margin-bottom: 1rem; border-radius: 4px;"></div>
            
            <div class="location-inputs">
              <div class="form-group">
                <label for="pinned-latitude">Latitude</label>
                <input type="number" id="pinned-latitude" step="0.00000001" min="-90" max="90" placeholder="e.g., 14.5799">
              </div>
              
              <div class="form-group">
                <label for="pinned-longitude">Longitude</label>
                <input type="number" id="pinned-longitude" step="0.00000001" min="-180" max="180" placeholder="e.g., 121.0625">
              </div>
            </div>

            <div class="location-instructions">
              <p><strong>How to pin:</strong></p>
              <ul>
                <li>Click on the map to place a marker</li>
                <li>Or enter latitude/longitude values manually</li>
                <li>Coordinates update in real-time</li>
              </ul>
            </div>

            <div class="location-info">
              <p id="location-status">No location pinned yet</p>
            </div>

            <p id="location-error" class="error-message" hidden></p>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="location-modal-cancel">Cancel</button>
            <button type="button" class="btn btn-primary" id="location-modal-save">Save Location Pin</button>
          </div>
        </div>
      </div>
    `;

    // Append to body if not already present
    if (!document.getElementById('booking-location-modal')) {
      document.body.insertAdjacentHTML('beforeend', modalHtml);
    }

    this.modal = document.getElementById('booking-location-modal');
    this.setupEventListeners();
  }

  /**
   * Setup event listeners for modal and inputs
   */
  setupEventListeners() {
    document.getElementById('location-modal-close')?.addEventListener('click', () => this.close());
    document.getElementById('location-modal-cancel')?.addEventListener('click', () => this.close());
    document.getElementById('location-modal-save')?.addEventListener('click', () => this.saveLocation());

    // Manual coordinate input
    document.getElementById('pinned-latitude')?.addEventListener('change', () => this.updateFromInputs());
    document.getElementById('pinned-longitude')?.addEventListener('change', () => this.updateFromInputs());
  }

  /**
   * Open modal for a specific booking
   */
  async open(booking) {
    this.currentBooking = booking;
    this.isOpen = true;
    this.modal.hidden = false;

    // Clear any previous state
    this.clearError();
    this.markerInstance = null;

    // Load existing coordinates if available
    if (booking.pinned_latitude && booking.pinned_longitude) {
      document.getElementById('pinned-latitude').value = booking.pinned_latitude;
      document.getElementById('pinned-longitude').value = booking.pinned_longitude;
      this.updateLocationStatus();
    } else {
      document.getElementById('pinned-latitude').value = '';
      document.getElementById('pinned-longitude').value = '';
      document.getElementById('location-status').textContent = 'No location pinned yet';
    }

    // Initialize map if not already done
    if (!this.mapInstance) {
      await this.initializeMap();
    }

    // Center map on existing pin or default location
    const lat = parseFloat(document.getElementById('pinned-latitude').value) || 14.5799;
    const lng = parseFloat(document.getElementById('pinned-longitude').value) || 121.0625;
    
    if (this.mapInstance) {
      this.mapInstance.setView([lat, lng], 15);
      if (booking.pinned_latitude && booking.pinned_longitude) {
        this.addMarker(lat, lng);
      }
    }
  }

  /**
   * Initialize Leaflet map (uses Leaflet.js from CDN)
   */
  async initializeMap() {
    // Load Leaflet CSS if not already loaded
    if (!document.querySelector('link[href*="leaflet.css"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.css';
      document.head.appendChild(link);
    }

    // Load Leaflet JS if not already loaded
    if (typeof L === 'undefined') {
      return new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.js';
        script.onload = () => {
          this.createMapInstance();
          resolve();
        };
        document.head.appendChild(script);
      });
    } else {
      this.createMapInstance();
    }
  }

  /**
   * Create Leaflet map instance
   */
  createMapInstance() {
    const mapContainer = document.getElementById('booking-location-map');
    if (!mapContainer || this.mapInstance) return;

    const defaultLat = 14.5799; // Philippines default
    const defaultLng = 121.0625;

    this.mapInstance = L.map(mapContainer).setView([defaultLat, defaultLng], 15);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(this.mapInstance);

    // Handle map clicks for pinning
    this.mapInstance.on('click', (e) => {
      const { lat, lng } = e.latlng;
      this.setCoordinates(lat, lng);
      this.addMarker(lat, lng);
    });
  }

  /**
   * Add or update marker on map
   */
  addMarker(lat, lng) {
    if (!this.mapInstance) return;

    // Remove existing marker
    if (this.markerInstance) {
      this.mapInstance.removeLayer(this.markerInstance);
    }

    // Add new marker
    this.markerInstance = L.marker([lat, lng], {
      title: 'Pinned Location'
    }).addTo(this.mapInstance);

    // Add popup
    this.markerInstance.bindPopup(`
      <div>
        <strong>Booking Location</strong><br>
        Lat: ${lat.toFixed(6)}<br>
        Lng: ${lng.toFixed(6)}
      </div>
    `).openPopup();

    this.mapInstance.setView([lat, lng], 15);
  }

  /**
   * Set coordinates and update UI
   */
  setCoordinates(lat, lng) {
    document.getElementById('pinned-latitude').value = lat.toFixed(8);
    document.getElementById('pinned-longitude').value = lng.toFixed(8);
    this.updateLocationStatus();
  }

  /**
   * Update from manual input fields
   */
  updateFromInputs() {
    const lat = parseFloat(document.getElementById('pinned-latitude').value);
    const lng = parseFloat(document.getElementById('pinned-longitude').value);

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      this.addMarker(lat, lng);
      this.updateLocationStatus();
    }
  }

  /**
   * Update location status text
   */
  updateLocationStatus() {
    const lat = document.getElementById('pinned-latitude').value;
    const lng = document.getElementById('pinned-longitude').value;

    if (lat && lng) {
      document.getElementById('location-status').textContent = `📍 Location pinned: (${lat}, ${lng})`;
    } else {
      document.getElementById('location-status').textContent = 'No location pinned yet';
    }
  }

  /**
   * Save location to database
   */
  async saveLocation() {
    const lat = parseFloat(document.getElementById('pinned-latitude').value);
    const lng = parseFloat(document.getElementById('pinned-longitude').value);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      this.showError('Please enter valid latitude and longitude values');
      return;
    }

    if (Math.abs(lat) > 90) {
      this.showError('Latitude must be between -90 and 90');
      return;
    }

    if (Math.abs(lng) > 180) {
      this.showError('Longitude must be between -180 and 180');
      return;
    }

    try {
      const { error } = await supabaseClient
        .from('bookings')
        .update({
          pinned_latitude: lat,
          pinned_longitude: lng,
          location_pinned_at: new Date().toISOString()
        })
        .eq('id', this.currentBooking.id);

      if (error) {
        this.showError(`Failed to save location: ${error.message}`);
        return;
      }

      this.close();
      
      // Trigger dashboard refresh if available
      if (typeof loadDashboard === 'function') {
        await loadDashboard();
      }
    } catch (error) {
      this.showError(`Error saving location: ${error.message}`);
    }
  }

  /**
   * Close modal
   */
  close() {
    this.isOpen = false;
    this.modal.hidden = true;
    this.currentBooking = null;
  }

  /**
   * Show error message
   */
  showError(message) {
    const errorEl = document.getElementById('location-error');
    errorEl.textContent = message;
    errorEl.hidden = false;
  }

  /**
   * Clear error message
   */
  clearError() {
    const errorEl = document.getElementById('location-error');
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  /**
   * Get display text for coordinates
   */
  static getLocationDisplay(booking) {
    if (booking.pinned_latitude && booking.pinned_longitude) {
      return `📍 ${booking.pinned_latitude.toFixed(6)}, ${booking.pinned_longitude.toFixed(6)}`;
    }
    return '—';
  }
}

// Initialize globally
const bookingLocationPinner = new BookingLocationPinner();

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => bookingLocationPinner.init());
} else {
  bookingLocationPinner.init();
}
