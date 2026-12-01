// node imports.test.mjs: files from banks and phones
import { csv, date, amount, shortName, table, appleHealth } from './imports.js';
let bad = 0;
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
check('csv', csv('﻿a,"b ""c"", d"\r\n1,"two\nlines"\r\n\r\n'), [['a', 'b "c", d'], ['1', 'two\nlines']]);
check('other separators', [csv('a;b\n1;2')[1], csv('a\tb\n1\t2')[1]], [['1', '2'], ['1', '2']]);
check('dates', ['02/12/2026', '2-12-26', '2026-12-02T08:00', '02 Dec 2026', '2-Dec-26', 'Dec 2, 2026', '31/02/2026', '12/2026', 'x', '', null].map(d => date(d)), ['2026-12-02', '2026-12-02', '2026-12-02', '2026-12-02', '2026-12-02', '2026-12-02', null, null, null, null, null]);
check('month first', date('12/25/2026', true), '2026-12-25');
check('amounts', ['1,234.50', '₹ 99', '(45.00)', '-12', '', 'abc', 'Rs.500'].map(amount), [1234.5, 99, -45, -12, null, null, 500]);
check('names', ['UPI-SWIGGY-swiggy@ybl-HDFC0001234-441234567890', 'POS 4412XX AMAZON RETAIL INDIA', 'UPI/412345/UBER INDIA/uber@axl/Payment', '123456'].map(shortName), ['swiggy', 'amazon retail', 'uber', '']);
const L = t => table(t).list.map(e => `${e.kind} ${e.n} ${e.what ?? ''} ${e.cat ?? ''} ${e.date}`.replace(/ +/g, ' '));
check('a bank statement with lines above the table', L('HDFC BANK LTD,,,\nStatement of account,,,\nDate,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance\n02/12/26,UPI-SWIGGY-swiggy@ybl-441,"1,250.00",,900\n01/12/26,SALARY,,50000,2150\n01/12/26,UPI-UBER INDIA-uber@axl,180,,2150\n'), ['spend 1250 swiggy food 2026-12-02', 'spend 180 uber transport 2026-12-01']);
check('amount with a Dr/Cr column', L('Txn Date,Description,Amount,Dr/Cr\n02-12-2026,ZOMATO ORDER,300,DR\n02-12-2026,REFUND,20,CR\n'), ['spend 300 zomato order food 2026-12-02']);
check('signed amounts', L('Date,Amount,Details\n12/25/2026,-9.50,COFFEE BAR\n12/26/2026,100,PAY\n'), ['spend 9.5 coffee bar food 2026-12-25']);
check('plain expenses', L('date,amount,note\n2026-12-01,60,chai\n2026-12-01,40,bus\n'), ['spend 60 chai food 2026-12-01', 'spend 40 bus transport 2026-12-01']);
check('steps and sleep by day', L('Date,Steps,Sleep (min),Water ml\n2026-12-01,8000,420,1000\n2026-12-02,0,,\n'), ['steps 8000 2026-12-01', 'water 4 2026-12-01', 'sleep 7 2026-12-01']);
check('steps by the hour add up', L('date,step count\n2026-12-01 08:00,500\n2026-12-01 09:00,700\n'), ['steps 1200 2026-12-01']);
for (const s of ['', 'hello', 'a,b\n1,2', 'Date,Colour\n2026-12-01,red', '\0\0\0', '"', 'Date,Amount\n', '{"a":1}']) check(`nothing in ${JSON.stringify(s)}`, table(s).list, []);
const R = (type, src, value, a, b, unit = 'count') => `<Record type="${type}" sourceName="${src}" unit="${unit}" creationDate="x" startDate="2026-12-01 ${a} +0530" endDate="${b} +0530" value="${value}">\n<MetadataEntry key="a>b" value="1"/></Record>\n`, ST = 'HKQuantityTypeIdentifierStepCount', SL = 'HKCategoryTypeIdentifierSleepAnalysis';
const xml = '<?xml version="1.0"?><!DOCTYPE HealthData [<!ELEMENT Record (x)>]><HealthData>' + R(ST, 'iPhone', 500, '08:00:00', '2026-12-01 08:10:00') + R(ST, 'iPhone', 700, '09:00:00', '2026-12-01 09:10:00') + R(ST, 'Watch', 1100, '08:00:00', '2026-12-01 09:10:00') + R(SL, 'Watch', 'HKCategoryValueSleepAnalysisAsleepCore', '23:00:00', '2026-12-02 03:00:00') + R(SL, 'Watch', 'HKCategoryValueSleepAnalysisAsleepREM', '23:30:00', '2026-12-02 05:00:00') + R(SL, 'Watch', 'HKCategoryValueSleepAnalysisInBed', '20:00:00', '2026-12-02 08:00:00') + R('HKQuantityTypeIdentifierDietaryWater', 'App', 500, '08:00:00', '2026-12-01 08:00:00', 'mL') + R('HKQuantityTypeIdentifierHeartRate', 'W', 80, '08:00:00', '2026-12-01 08:00:00') + '</HealthData>';
for (const size of [1e6, 37, 7]) { const parts = []; for (let i = 0; i < xml.length; i += size) parts.push(xml.slice(i, i + size)); check(`Apple Health, ${size} at a time`, (await appleHealth(parts)).map(e => `${e.kind} ${e.n} ${e.date} ${e.src}`), ['steps 1200 2026-12-01 iPhone', 'steps 1100 2026-12-01 Watch', 'sleep 6 2026-12-02 Watch', 'water 2 2026-12-01 App']); }
check('not a health file', [await appleHealth(['<html>']), await appleHealth(['<Record '.repeat(1000)])], [[], []]);
const t0 = Date.now(); table('Date,Amount,Details\n' + '2026-12-01,10,shop\n'.repeat(50000)); table('"' + 'a,'.repeat(300000)); check('big files are quick', Date.now() - t0 < 4000, true);
console.log(bad ? `${bad} failed` : 'imports ok'); process.exit(bad ? 1 : 0);
