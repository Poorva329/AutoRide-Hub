import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

function makeMarkerIcon(color, label) {
  return L.divIcon({
    className: '',
    html: `<div style="
      width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);
      background:${color};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);
      display:flex;align-items:center;justify-content:center;
    "><span style="transform:rotate(45deg);color:#fff;font-size:11px;font-weight:800;">${label}</span></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28],
  });
}

const pickupIcon = makeMarkerIcon('#0b868a', 'P');
const dropIcon = makeMarkerIcon('#dc2626', 'D');
const driverIcon = makeMarkerIcon('#0f2b48', 'A');

export default function MapWidget({
  pickup,
  drop,
  driverLocation,
  routeGeometry = [],
  height = 360,
  onMapClick,
  center = [12.9716, 77.5946],
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { zoomControl: true }).setView(center, 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handler = (e) => {
      if (onMapClick) onMapClick({ lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) });
    };
    map.off('click');
    if (onMapClick) map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [onMapClick]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds = [];

    if (pickup?.lat != null && pickup?.lng != null) {
      L.marker([pickup.lat, pickup.lng], { icon: pickupIcon }).bindPopup('Pickup Location').addTo(layer);
      bounds.push([pickup.lat, pickup.lng]);
    }
    if (drop?.lat != null && drop?.lng != null) {
      L.marker([drop.lat, drop.lng], { icon: dropIcon }).bindPopup('Destination').addTo(layer);
      bounds.push([drop.lat, drop.lng]);
    }
    if (driverLocation?.lat != null && driverLocation?.lng != null) {
      L.marker([driverLocation.lat, driverLocation.lng], { icon: driverIcon })
        .bindPopup('Shared Driver Location')
        .addTo(layer);
      bounds.push([driverLocation.lat, driverLocation.lng]);
    }

    if (Array.isArray(routeGeometry) && routeGeometry.length >= 2) {
      L.polyline(routeGeometry, { color: '#0b868a', weight: 4, opacity: 0.85 }).addTo(layer);
    } else if (pickup?.lat != null && drop?.lat != null) {
      L.polyline([[pickup.lat, pickup.lng], [drop.lat, drop.lng]], {
        color: '#0b868a',
        weight: 3,
        dashArray: '6, 8',
      }).addTo(layer);
    }

    if (bounds.length >= 2) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    }
  }, [pickup, drop, driverLocation, routeGeometry]);

  return (
    <div
      ref={containerRef}
      className="map-container"
      style={{ height }}
      aria-label="OpenStreetMap route view"
    />
  );
}
