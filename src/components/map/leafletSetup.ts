/**
 * leaflet.markercluster (UMD) membaca objek global `L` dan menambahkan
 * `L.MarkerClusterGroup` ke dalamnya. Build ESM Leaflet mengekspor namespace yang
 * tidak dapat diubah, sehingga kita membuat salinan objek yang dapat diperluas,
 * memasangnya sebagai `window.L`, lalu modul ini HARUS diimpor sebelum
 * 'leaflet.markercluster'.
 */
import * as LeafletNS from 'leaflet';

const L = { ...LeafletNS } as typeof LeafletNS;

declare global {
  interface Window {
    L: typeof LeafletNS;
  }
}

if (typeof window !== 'undefined') window.L = L;

export default L;
