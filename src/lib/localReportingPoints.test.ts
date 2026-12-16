import { localReportingPointsOf, withLocalReportingPoints } from './localReportingPoints';

test('Johannisberg is left and joined via Dingtuna, added once to what openAIP has', () => {
  const info = withLocalReportingPoints({ code: 'ESSX', circuits: [], reportingPoints: [] });
  expect(info.reportingPoints).toEqual([{ name: 'DINGTUNA', lat: 59.5724, lon: 16.3887, compulsory: true, mandatory: true }]);
  expect(withLocalReportingPoints(info).reportingPoints).toHaveLength(1);
  const other = { code: 'ESOW', circuits: [], reportingPoints: [] };
  expect(withLocalReportingPoints(other)).toBe(other);
  expect(localReportingPointsOf(['ESOW', 'ESSX']).map(p => `${p.airport} ${p.name}`)).toEqual(['ESSX DINGTUNA']);
});
