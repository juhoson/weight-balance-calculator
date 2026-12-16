import { localReportingPointsOf, withLocalReportingPoints } from './localReportingPoints';

test('Johannisberg is left and joined south of Örtagården and via Dingtuna, added once to what openAIP has', () => {
  const info = withLocalReportingPoints({ code: 'ESSX', circuits: [], reportingPoints: [] });
  expect(info.reportingPoints.map(p => p.name)).toEqual(['ÖRTAGÅRDEN S', 'DINGTUNA']);
  expect(info.reportingPoints.every(p => p.mandatory && p.compulsory)).toBe(true);
  expect(withLocalReportingPoints(info).reportingPoints).toHaveLength(2);
  const other = { code: 'ESOW', circuits: [], reportingPoints: [] };
  expect(withLocalReportingPoints(other)).toBe(other);
  expect(localReportingPointsOf(['ESOW', 'ESSX']).map(p => `${p.airport} ${p.name}`)).toEqual(['ESSX ÖRTAGÅRDEN S', 'ESSX DINGTUNA']);
});
