import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { SEEKING_ALPHA_SUPPLEMENTS } from '../data/seekingAlphaData';
import {
  buildPeersComparison,
  calculateDcfValuation,
  calculateDdmValuation,
  computeDividendGrades,
  computeFactorGrades,
  getDefaultDcfInputs,
  getDefaultDdmInputs,
} from './companyAnalysisCalc';

test('computeFactorGrades calculează ponderi transparente și note valide pentru AAPL și tratează onest ETF-urile', () => {
  const aaplGrades = computeFactorGrades(
    MOCK_COMPANIES.AAPL,
    MOCK_COMPANIES,
    SEEKING_ALPHA_SUPPLEMENTS.AAPL,
  );
  assert.equal(aaplGrades.ticker, 'AAPL');
  assert.equal(aaplGrades.factors.length, 5);
  const weightSum = aaplGrades.factors.reduce((sum, f) => sum + f.weightPercent, 0);
  assert.equal(weightSum, 100);
  assert.notEqual(aaplGrades.overallGrade, 'indisponibil');
  assert.ok(aaplGrades.overallScore !== null && aaplGrades.overallScore > 0);
  assert.ok(aaplGrades.factors.every((f) => f.grade !== 'indisponibil'));

  const vwceGrades = computeFactorGrades(
    MOCK_COMPANIES['VWCE.DE'],
    MOCK_COMPANIES,
    SEEKING_ALPHA_SUPPLEMENTS['VWCE.DE'],
  );
  const growth = vwceGrades.factors.find((f) => f.id === 'growth');
  const prof = vwceGrades.factors.find((f) => f.id === 'profitability');
  const rev = vwceGrades.factors.find((f) => f.id === 'revisions');
  const mom = vwceGrades.factors.find((f) => f.id === 'momentum');
  assert.equal(growth?.grade, 'indisponibil');
  assert.equal(prof?.grade, 'indisponibil');
  assert.equal(rev?.grade, 'indisponibil');
  assert.notEqual(mom?.grade, 'indisponibil');
});

test('computeDividendGrades evaluează companiile plătitoare și întoarce indisponibil pentru non-plătitoare', () => {
  const jnj = computeDividendGrades(MOCK_COMPANIES.JNJ, MOCK_COMPANIES);
  assert.equal(jnj.available, true);
  assert.equal(jnj.items.length, 4);
  assert.notEqual(jnj.overallGrade, 'indisponibil');
  assert.ok(jnj.overallScore !== null && jnj.overallScore >= 70);

  const tlv = computeDividendGrades(MOCK_COMPANIES['TLV.RO'], MOCK_COMPANIES);
  assert.equal(tlv.available, true);
  assert.equal(tlv.items.length, 4);

  const amzn = computeDividendGrades(MOCK_COMPANIES.AMZN, MOCK_COMPANIES);
  assert.equal(amzn.available, false);
  assert.equal(amzn.overallGrade, 'indisponibil');
  assert.equal(amzn.items.length, 0);
});

test('buildPeersComparison construiește tabel comparativ cu compania curentă pe primul loc și peers expliciți', () => {
  const rows = buildPeersComparison(
    MOCK_COMPANIES.AAPL,
    MOCK_COMPANIES,
    SEEKING_ALPHA_SUPPLEMENTS,
  );
  assert.ok(rows.length >= 3);
  assert.equal(rows[0].ticker, 'AAPL');
  assert.equal(rows[0].isCurrent, true);
  assert.ok(rows.some((r) => r.ticker === 'MSFT' && !r.isCurrent));
});

test('calculateDcfValuation recalculează la modificarea WACC și marchează indisponibil pentru ETF / bănci fără FCF', () => {
  const baseInputs = getDefaultDcfInputs(MOCK_COMPANIES.AAPL);
  const baseDcf = calculateDcfValuation(
    MOCK_COMPANIES.AAPL,
    SEEKING_ALPHA_SUPPLEMENTS.AAPL,
    baseInputs,
  );
  assert.equal(baseDcf.available, true);
  assert.ok(baseDcf.intrinsicValuePerShare !== null && baseDcf.intrinsicValuePerShare > 0);
  assert.ok(baseDcf.targetBuyPriceWithMos !== null && baseDcf.targetBuyPriceWithMos < baseDcf.intrinsicValuePerShare);
  assert.equal(baseDcf.projectedYears.length, baseInputs.projectionYears);

  const higherWaccDcf = calculateDcfValuation(
    MOCK_COMPANIES.AAPL,
    SEEKING_ALPHA_SUPPLEMENTS.AAPL,
    { ...baseInputs, waccPercent: baseInputs.waccPercent + 2 },
  );
  assert.equal(higherWaccDcf.available, true);
  assert.ok(
    higherWaccDcf.intrinsicValuePerShare !== null &&
      baseDcf.intrinsicValuePerShare !== null &&
      higherWaccDcf.intrinsicValuePerShare < baseDcf.intrinsicValuePerShare,
  );

  const vwceDcf = calculateDcfValuation(
    MOCK_COMPANIES['VWCE.DE'],
    SEEKING_ALPHA_SUPPLEMENTS['VWCE.DE'],
    getDefaultDcfInputs(MOCK_COMPANIES['VWCE.DE']),
  );
  assert.equal(vwceDcf.available, false);
  assert.ok((vwceDcf.reasonIfUnavailable ?? '').length > 10);

  const tlvDcf = calculateDcfValuation(
    MOCK_COMPANIES['TLV.RO'],
    SEEKING_ALPHA_SUPPLEMENTS['TLV.RO'],
    getDefaultDcfInputs(MOCK_COMPANIES['TLV.RO']),
  );
  assert.equal(tlvDcf.available, false);
});

test('calculateDdmValuation calculează Gordon + 2 etape pentru plătitori și respinge r <= g sau non-plătitori', () => {
  const defaults = getDefaultDdmInputs(MOCK_COMPANIES.JNJ);
  const jnjDdm = calculateDdmValuation(MOCK_COMPANIES.JNJ, defaults);
  assert.equal(jnjDdm.available, true);
  assert.ok(jnjDdm.gordonValuePerShare !== null && jnjDdm.gordonValuePerShare > 0);
  assert.ok(jnjDdm.twoStageValuePerShare !== null && jnjDdm.twoStageValuePerShare > 0);
  assert.ok(
    jnjDdm.targetBuyPriceWithMos !== null &&
      jnjDdm.twoStageValuePerShare !== null &&
      jnjDdm.targetBuyPriceWithMos < jnjDdm.twoStageValuePerShare,
  );

  const invalidSpread = calculateDdmValuation(MOCK_COMPANIES.JNJ, {
    ...defaults,
    requiredReturnPercent: 4,
    perpetualGrowthPercent: 4,
  });
  assert.equal(invalidSpread.available, false);

  const amznDdm = calculateDdmValuation(
    MOCK_COMPANIES.AMZN,
    getDefaultDdmInputs(MOCK_COMPANIES.AMZN),
  );
  assert.equal(amznDdm.available, false);
});
