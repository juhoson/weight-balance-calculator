import L from 'leaflet';
import { noiseAreas, noiseRule } from '../../lib/noiseAreas';

/**
 * The noise-sensitive areas (the AIP's and fields' own) (not in the airspace tiles, which come from openAIP) drawn over the
 * map from the app's own data, so they show offline too: a dashed red outline over a light tint, with
 * the rule on hover or tap.
 */
export function noiseLayer(): L.LayerGroup {
  const group = L.layerGroup();
  for (const a of noiseAreas()) {
    const rule = `Noise-sensitive area: ${noiseRule(a)}`;
    L.polygon(a.polygon.map(([lon, lat]) => [lat, lon] as [number, number]), {
      color: '#b91c1c', weight: 1.5, dashArray: '5 4', fillColor: '#dc2626', fillOpacity: 0.12, interactive: true,
      className: 'noise-area',
    }).bindTooltip(`<b>${a.name}</b><br>${rule}`, { sticky: true }).addTo(group);
  }
  return group;
}
