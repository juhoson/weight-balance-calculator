import { surfaceWords } from './runwaySurface';

describe('surfaceWords', () => {
  it.each([
    ['ASP', 'asphalt'], ['asph-g', 'asphalt'], ['CON', 'concrete'], ['PEM', 'paved'],
    ['G', 'grass'], ['GRE', 'grass'], ['TURF-F', 'grass'], ['GRASSED BROWN CLAY', 'grass/dirt'],
    ['GVL', 'gravel'], ['GRVL-G', 'gravel'], ['EARTH', 'dirt'], ['WATER', 'water'],
    ['ASPH-TURF', 'asphalt/grass'], ['TURF/DIRT', 'grass/dirt'], ['TURF-GRVL', 'grass/gravel'],
  ])('%s is %s', (code, words) => expect(surfaceWords(code)).toBe(words));

  it.each(['UNK', 'X', 'N', '', null, undefined, 'QZ'])('%s says nothing', code =>
    expect(surfaceWords(code)).toBeNull());

  it('keeps a long code it does not know, in lower case', () =>
    expect(surfaceWords('PIÇARRA')).toBe('piçarra'));
});
