/* WGS84 UTM conversion for the offline map.
   Standard series formulas, no external dependency. */
(() => {
  'use strict';

  const A = 6378137.0;
  const F = 1 / 298.257223563;
  const K0 = 0.9996;
  const E2 = F * (2 - F);
  const EP2 = E2 / (1 - E2);
  const E1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));

  function radians(value) { return value * Math.PI / 180; }
  function degrees(value) { return value * 180 / Math.PI; }
  function zoneFor(lon) {
    const zone = Math.floor((lon + 180) / 6) + 1;
    return Math.max(1, Math.min(60, zone));
  }

  function fromLatLon(lat, lon) {
    const latitude = Number(lat);
    const longitude = Number(lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude) > 84 || Math.abs(longitude) > 180) return null;
    const zone = zoneFor(longitude);
    const lonOrigin = (zone - 1) * 6 - 180 + 3;
    const phi = radians(latitude);
    const lambda = radians(longitude);
    const lambda0 = radians(lonOrigin);
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const tanPhi = Math.tan(phi);
    const N = A / Math.sqrt(1 - E2 * sinPhi * sinPhi);
    const T = tanPhi * tanPhi;
    const C = EP2 * cosPhi * cosPhi;
    const Aterm = cosPhi * (lambda - lambda0);
    const M = A * ((1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 * E2 * E2 / 256) * phi -
      (3 * E2 / 8 + 3 * E2 * E2 / 32 + 45 * E2 * E2 * E2 / 1024) * Math.sin(2 * phi) +
      (15 * E2 * E2 / 256 + 45 * E2 * E2 * E2 / 1024) * Math.sin(4 * phi) -
      (35 * E2 * E2 * E2 / 3072) * Math.sin(6 * phi));
    const easting = K0 * N * (Aterm + (1 - T + C) * Math.pow(Aterm, 3) / 6 +
      (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Math.pow(Aterm, 5) / 120) + 500000;
    let northing = K0 * (M + N * tanPhi * (Aterm * Aterm / 2 +
      (5 - T + 9 * C + 4 * C * C) * Math.pow(Aterm, 4) / 24 +
      (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Math.pow(Aterm, 6) / 720));
    if (latitude < 0) northing += 10000000;
    return {
      zone: zone,
      hemisphere: latitude < 0 ? 'S' : 'N',
      easting: easting,
      northing: northing
    };
  }

  function toLatLon(zone, hemisphere, easting, northing) {
    const zoneNumber = Number(zone);
    const east = Number(easting);
    const north = Number(northing);
    if (!Number.isFinite(zoneNumber) || zoneNumber < 1 || zoneNumber > 60 ||
        !Number.isFinite(east) || !Number.isFinite(north)) return null;
    const south = String(hemisphere || 'N').toUpperCase() === 'S';
    const x = east - 500000;
    const y = south ? north - 10000000 : north;
    const lonOrigin = (zoneNumber - 1) * 6 - 180 + 3;
    const M = y / K0;
    const mu = M / (A * (1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 * E2 * E2 / 256));
    const phi1 = mu + (3 * E1 / 2 - 27 * Math.pow(E1, 3) / 32) * Math.sin(2 * mu) +
      (21 * E1 * E1 / 16 - 55 * Math.pow(E1, 4) / 32) * Math.sin(4 * mu) +
      (151 * Math.pow(E1, 3) / 96) * Math.sin(6 * mu) +
      (1097 * Math.pow(E1, 4) / 512) * Math.sin(8 * mu);
    const sinPhi1 = Math.sin(phi1);
    const cosPhi1 = Math.cos(phi1);
    const tanPhi1 = Math.tan(phi1);
    const C1 = EP2 * cosPhi1 * cosPhi1;
    const T1 = tanPhi1 * tanPhi1;
    const N1 = A / Math.sqrt(1 - E2 * sinPhi1 * sinPhi1);
    const R1 = A * (1 - E2) / Math.pow(1 - E2 * sinPhi1 * sinPhi1, 1.5);
    const D = x / (N1 * K0);
    const latitude = phi1 - (N1 * tanPhi1 / R1) * (D * D / 2 -
      (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * Math.pow(D, 4) / 24 +
      (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * Math.pow(D, 6) / 720);
    const longitude = radians(lonOrigin) + (D -
      (1 + 2 * T1 + C1) * Math.pow(D, 3) / 6 +
      (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * Math.pow(D, 5) / 120) / cosPhi1;
    return { lat: degrees(latitude), lon: degrees(longitude) };
  }

  function format(lat, lon, digits) {
    const value = fromLatLon(lat, lon);
    if (!value) return '';
    const precision = digits === undefined ? 0 : Math.max(0, Math.min(3, digits));
    return value.zone + value.hemisphere + ' ' +
      value.easting.toFixed(precision) + 'E ' + value.northing.toFixed(precision) + 'N';
  }

  window.LifeboatUtm = {
    fromLatLon: fromLatLon,
    toLatLon: toLatLon,
    format: format,
    zoneFor: zoneFor
  };
})();
