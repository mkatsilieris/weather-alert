import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metarHasRain, metarSeesWeather } from './metar.js';

test('rain at the station', () => {
  for (const wx of ['RA', '-RA', '+SHRA', 'TSRA', '-DZ', 'RADZ', '-RASN'])
    assert.equal(metarHasRain(`METAR LGEL 231450Z VRB03KT 7000 ${wx} FEW015 SCT025 14/13 Q1015`), true, wx);
});

test('not rain: dry, nearby, recent, or only forecast', () => {
  assert.equal(metarHasRain('METAR LGAV 231450Z VRB03KT 9000 FEW015 SCT018 16/13 Q1016 NOSIG'), false);
  assert.equal(metarHasRain('METAR LGAV 231450Z 09004KT 9000 VCSH FEW015 16/13 Q1016'), false);
  assert.equal(metarHasRain('METAR LGAV 231450Z 09004KT 9999 FEW015 16/13 Q1016 RERA'), false);
  assert.equal(metarHasRain('METAR LGAV 231450Z 09004KT 9999 FEW015 16/13 Q1016 TEMPO 4000 SHRA'), false);
});

test('an automatic station without a weather sensor is not a witness', () => {
  assert.equal(metarSeesWeather('METAR LGSO 231450Z AUTO 14018KT //// // ////// 17/13 Q1016 RE//'), false);
  assert.equal(metarSeesWeather('METAR LGEL 231450Z VRB03KT 7000 RA FEW015 14/13 Q1015'), true);
});
