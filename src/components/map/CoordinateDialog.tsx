import { useEffect, useState } from 'react';
import { Crosshair, MapPin, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Dialog } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { Alert, Field, Input } from '@/components/ui/primitives';
import { useUiStore, toast } from '@/stores/uiStore';
import { usePlanningStore } from '@/stores/planningStore';
import { useDerived } from '@/hooks/useDerived';
import { parseLatLonInput, validateLatLon, formatLatLon } from '@/utils/coordinates';

/** Input koordinat manual — disimpan di Local Storage (localCoordinates), tidak ditulis ke spreadsheet. */
export function CoordinateDialog() {
  const locationId = useUiStore((s) => s.coordinateLocationId);
  const close = useUiStore((s) => s.openCoordinate);
  const setPick = useUiStore((s) => s.setPickCoordinateFor);
  const { idx, data } = useDerived();
  const setCoord = usePlanningStore((s) => s.setLocalCoordinate);
  const removeCoord = usePlanningStore((s) => s.removeLocalCoordinate);
  const navigate = useNavigate();
  const loc = locationId ? idx.locationById.get(locationId) : undefined;
  const existing = locationId ? data.localCoordinates[locationId] : undefined;
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [note, setNote] = useState('');
  const [paste, setPaste] = useState('');

  useEffect(() => {
    if (!locationId) return;
    setLat(existing ? String(existing.lat) : '');
    setLon(existing ? String(existing.lon) : '');
    setNote(existing?.note ?? '');
    setPaste('');
  }, [locationId, existing]);

  if (!loc) return null;
  const latN = Number(lat.replace(',', '.'));
  const lonN = Number(lon.replace(',', '.'));
  const error = lat && lon ? validateLatLon(latN, lonN) : null;

  const save = () => {
    const err = validateLatLon(latN, lonN);
    if (err) {
      toast.error('Koordinat tidak valid', err);
      return;
    }
    setCoord(loc.id, latN, lonN, note);
    toast.success('Koordinat tersimpan di perangkat ini', `${loc.name}: ${formatLatLon(latN, lonN)}`);
    close(null);
  };

  return (
    <Dialog
      open
      onClose={() => close(null)}
      title="Koordinat Lokasi (lokal)"
      description={`${loc.name} · ${loc.unitKerja || 'Unit tidak diisi'}`}
      footer={
        <>
          {existing && (
            <Button
              variant="outline"
              className="mr-auto text-red-600"
              onClick={() => {
                removeCoord(loc.id);
                toast.info('Koordinat manual dihapus');
                close(null);
              }}
            >
              <Trash2 /> Hapus koordinat manual
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => {
              setPick(loc.id);
              close(null);
              navigate('/');
              toast.info('Klik titik di peta', 'Klik lokasi pada peta untuk menetapkan koordinat. Tekan Batal pada banner untuk keluar.');
            }}
          >
            <Crosshair /> Pilih di peta
          </Button>
          <Button onClick={save} disabled={!lat || !lon || !!error}>
            <MapPin /> Simpan
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Alert tone="info">
          Koordinat ini hanya disimpan di Local Storage browser ini dan <b>tidak</b> ditulis ke Google Spreadsheet. Koordinat manual mengesampingkan koordinat yang terbaca dari data sumber.
        </Alert>
        {loc.sourceCoordinate && (
          <p className="text-xs text-slate-600">
            Koordinat dari sumber ({loc.sourceCoordinate.source === 'lot-text' ? 'terbaca dari teks Deskripsi LOT' : 'kolom koordinat'}):{' '}
            <b>{formatLatLon(loc.sourceCoordinate.lat, loc.sourceCoordinate.lon)}</b>
          </p>
        )}
        {loc.coordinateIssue && <Alert tone="warning">{loc.coordinateIssue}</Alert>}
        {loc.lotDescription && (
          <div className="rounded-xl bg-ios-fill p-2.5 text-xs text-slate-600">
            <span className="font-semibold">Deskripsi LOT (asli):</span> {loc.lotDescription}
          </div>
        )}
        <Field label="Tempel koordinat (lat, lon)" hint='Contoh: -6.2088, 106.8456 — lalu tekan "Terapkan".'>
          <div className="flex gap-2">
            <Input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="-6.2088, 106.8456" />
            <Button
              variant="outline"
              onClick={() => {
                const p = parseLatLonInput(paste);
                if (!p) return toast.error('Format tidak dikenali', 'Gunakan format "lat, lon" dalam derajat desimal.');
                setLat(String(p.lat));
                setLon(String(p.lon));
              }}
            >
              Terapkan
            </Button>
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitude" required>
            <Input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="-6.2088" />
          </Field>
          <Field label="Longitude" required>
            <Input inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} placeholder="106.8456" />
          </Field>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <Field label="Catatan sumber koordinat">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mis. hasil konfirmasi koordinator lapangan" />
        </Field>
      </div>
    </Dialog>
  );
}
