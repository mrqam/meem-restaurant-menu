import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export default function MapLocationPicker({ lat, lng, isAr, onSelectCoordinates }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);

  const initialLat = lat ? Number(lat) : 26.8833;
  const initialLng = lng ? Number(lng) : 40.32;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: lat && lng ? 16 : 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const customPin = L.divIcon({
      className: 'meem-map-pin',
      html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#FACC15;border:3px solid #0B0B0D;transform:rotate(-45deg);box-shadow:0 4px 12px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:50%;background:#0B0B0D;"></div></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    });

    const marker = L.marker([initialLat, initialLng], {
      draggable: true,
      icon: customPin,
    }).addTo(map);

    const emitCoords = (latlng) => {
      const la = latlng.lat.toFixed(6);
      const ln = latlng.lng.toFixed(6);
      onSelectCoordinates({
        lat: la,
        lng: ln,
        mapsUrl: `https://www.google.com/maps?q=${la},${ln}`,
      });
    };

    map.on('click', (e) => {
      marker.setLatLng(e.latlng);
      emitCoords(e.latlng);
    });

    marker.on('dragend', () => {
      emitCoords(marker.getLatLng());
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Fix Leaflet tile sizing inside <dialog>
    const t1 = setTimeout(() => map.invalidateSize(), 150);
    const t2 = setTimeout(() => map.invalidateSize(), 350);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mapRef.current && markerRef.current && lat && lng) {
      const target = [Number(lat), Number(lng)];
      markerRef.current.setLatLng(target);
      mapRef.current.setView(target, Math.max(mapRef.current.getZoom(), 15));
      mapRef.current.invalidateSize();
    }
  }, [lat, lng]);

  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold text-meem-600">
        {isAr
          ? 'اضغط على الخريطة أو اسحب الدبوس لتحديد موقعك:'
          : 'Tap on the map or drag the pin to set your location:'}
      </p>
      <div
        ref={containerRef}
        className="w-full h-52 rounded-2xl overflow-hidden border border-meem-300 z-0"
      />
    </div>
  );
}
