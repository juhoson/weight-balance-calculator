import { altimeterSetting, altimeterText } from './altimeter';

describe('altimeterSetting', () => {
  it('gives a US report its altimeter in inHg, from the A group', () => {
    const m = { raw: 'KEWR 200051Z 31012KT 10SM FEW250 M03/M14 A3021 RMK AO2 SLP231', qnhHpa: 1023 };
    expect(altimeterSetting(m)).toEqual({ label: 'Altimeter', value: '30.21', unit: 'inHg' });
    expect(altimeterText(m)).toBe('Altimeter 30.21 inHg');
  });
  it('gives others their QNH in hPa', () => {
    const m = { raw: 'ESOW 200050Z 24008KT 9999 BKN012 02/01 Q1012', qnhHpa: 1012.4 };
    expect(altimeterSetting(m)).toEqual({ label: 'QNH', value: '1012', unit: 'hPa' });
    expect(altimeterText(m)).toBe('QNH 1012');
  });
  it('is not fooled by other groups starting with A, and is null with nothing', () => {
    expect(altimeterSetting({ raw: 'ESSA 200050Z AUTO 24008KT 9999 Q1012', qnhHpa: 1012 })?.unit).toBe('hPa');
    expect(altimeterSetting({ raw: '', qnhHpa: null })).toBeNull();
    expect(altimeterText(null)).toBe('QNH –');
  });
});
