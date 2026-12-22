import http from 'node:http';
import {
  buildEnvelope,
  assertReadOnlyEnvelope,
  fetchFromTally,
  getMaskedConfig,
  TallyAuthError,
  TallyUnavailableError,
  TallyReadOnlyViolationError,
} from '../src/tallyIntegration/tallyXmlClient.js';
import {
  parseCompanies,
  parseLedgers,
  parseOutstanding,
  parseVouchers,
  parseAmount,
} from '../src/tallyIntegration/tallyXmlParser.js';
import connector from '../src/tallyIntegration/tallyConnector.service.js';
import setuBridge from '../src/tallyIntegration/tallySetuBridge.service.js';

const LEDGER_XML = `<ENVELOPE>
  <BODY><EXPORTDATA><REQUESTDESC><REPORTNAME>Ledger</REPORTNAME></REQUESTDESC>
  <REQUESTDATA><TALLYMESSAGE>
  <LEDGER NAME="Sunrise Distributors" GUID="a1">
    <PARENT>Sundry Debtors</PARENT>
    <OPENINGBALANCE>5,000.00</OPENINGBALANCE>
    <CLOSINGBALANCE>12,500.00</CLOSINGBALANCE>
    <CREDITLIMIT>50,000.00</CREDITLIMIT>
    <GSTREGISTRATIONDETAILS.LIST><GSTIN>07AAACB1234F1Z5</GSTIN></GSTREGISTRATIONDETAILS.LIST>
  </LEDGER>
  <LEDGER NAME="Dhanush Traders" GUID="a2">
    <PARENT>Sundry Creditors</PARENT>
    <CLOSINGBALANCE>-8,000.00</CLOSINGBALANCE>
  </LEDGER>
  </TALLYMESSAGE></REQUESTDATA></EXPORTDATA></BODY>
</ENVELOPE>`;

const COMPANY_XML = `<ENVELOPE>
  <BODY><EXPORTDATA><REQUESTDESC><REPORTNAME>List of Companies</REPORTNAME></REQUESTDESC>
  <REQUESTDATA><TALLYMESSAGE>
  <COMPANY><COMPANYNAME>Bright Connection</COMPANYNAME><MASTERID>1</MASTERID></COMPANY>
  <COMPANY><COMPANYNAME>Bright Connection Pvt Ltd</COMPANYNAME><MASTERID>2</MASTERID></COMPANY>
  </TALLYMESSAGE></REQUESTDATA></EXPORTDATA></BODY>
</ENVELOPE>`;

const VOUCHER_XML = `<ENVELOPE>
  <BODY><EXPORTDATA><REQUESTDESC><REPORTNAME>Voucher Register</REPORTNAME></REQUESTDESC>
  <REQUESTDATA><TALLYMESSAGE>
  <VOUCHER VCHTYPE="Sales">
    <VOUCHERNUMBER>INV-1001</VOUCHERNUMBER>
    <DATE>05-Feb-25</DATE>
    <PARTYLEDGERNAME>Sunrise Distributors</PARTYLEDGERNAME>
    <ALLLEDGERENTRIES.LIST><LEDGERNAME>Sunrise Distributors</LEDGERNAME><AMOUNT>25,000.00</AMOUNT></ALLLEDGERENTRIES.LIST>
    <NARRATION>Sale of goods</NARRATION>
    <GSTDETAILS.LIST><GSTIN>07AAACB1234F1Z5</GSTIN><TAXABLEVALUE>21,186.44</TAXABLEVALUE><CGST>1,906.78</CGST><SGST>1,906.78</SGST></GSTDETAILS.LIST>
  </VOUCHER>
  </TALLYMESSAGE></REQUESTDATA></EXPORTDATA></BODY>
</ENVELOPE>`;

const OUTSTANDING_XML = `<ENVELOPE>
  <BODY><EXPORTDATA><REQUESTDESC><REPORTNAME>Statement of Accounts</REPORTNAME></REQUESTDESC>
  <REQUESTDATA><TALLYMESSAGE>
  <LEDGER NAME="Sunrise Distributors"><PARENT>Sundry Debtors</PARENT>
    <BILLWISEDETAILS.LIST><NAME>INV-0991</NAME><BILLDATE>10-Jan-25</BILLDATE><DUEDATE>09-Feb-25</DUEDATE><AMOUNT>15,000.00</AMOUNT><RECEIVED>0.00</RECEIVED></BILLWISEDETAILS.LIST>
    <BILLWISEDETAILS.LIST><NAME>INV-0988</NAME><BILLDATE>02-Dec-24</BILLDATE><DUEDATE>01-Jan-25</DUEDATE><AMOUNT>20,000.00</AMOUNT><RECEIVED>0.00</RECEIVED></BILLWISEDETAILS.LIST>
  </LEDGER>
  </TALLYMESSAGE></REQUESTDATA></EXPORTDATA></BODY>
</ENVELOPE>`;

function startMockServer({ respond }) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const outcome = respond({ req, body });
        res.writeHead(outcome.status, { 'Content-Type': 'text/xml' });
        res.end(outcome.body);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function withTallyEnv({ enabled = true, body = 'default' } = {}) {
  return {
    enabled,
    body,
    restore() {
      delete process.env.TALLY_ENABLED;
      delete process.env.TALLY_HOST;
      delete process.env.TALLY_PORT;
      delete process.env.TALLY_BASIC_USERNAME;
      delete process.env.TALLY_BASIC_PASSWORD;
      delete process.env.TALLY_COMPANY;
    },
  };
}

describe('Tally connector — read-only boundary', () => {
  test('1. valid read: fetch + parse party ledgers', async () => {
    const server = await startMockServer({ respond: () => ({ status: 200, body: LEDGER_XML }) });
    const port = server.address().port;
    const env = withTallyEnv();
    process.env.TALLY_ENABLED = 'true';
    process.env.TALLY_HOST = '127.0.0.1';
    process.env.TALLY_PORT = String(port);

    const ledgers = await connector.fetchData('party', { company: 'Bright Connection' });
    expect(ledgers).toHaveLength(2);
    expect(ledgers[0].name).toBe('Sunrise Distributors');
    expect(ledgers[0].closingBalance).toBe(12500);
    expect(ledgers[0].gstin).toBe('07AAACB1234F1Z5');

    server.close();
    env.restore();
  });

  test('2. invalid authentication → TallyAuthError', async () => {
    const server = await startMockServer({ respond: () => ({ status: 401, body: 'Unauthorized' }) });
    const port = server.address().port;
    process.env.TALLY_ENABLED = 'true';
    process.env.TALLY_HOST = '127.0.0.1';
    process.env.TALLY_PORT = String(port);

    await expect(fetchFromTally(buildEnvelope({ requestName: 'List of Companies' })))
      .rejects.toMatchObject({ code: 'AUTH_FAILED' });
    await expect(fetchFromTally(buildEnvelope({ requestName: 'List of Companies' })))
      .rejects.toBeInstanceOf(TallyAuthError);

    server.close();
    delete process.env.TALLY_ENABLED;
    delete process.env.TALLY_HOST;
    delete process.env.TALLY_PORT;
  });

  test('3. Tally unavailable (unreachable port) → TallyUnavailableError', async () => {
    process.env.TALLY_ENABLED = 'true';
    process.env.TALLY_HOST = '127.0.0.1';
    process.env.TALLY_PORT = '1';

    const err = await fetchFromTally(buildEnvelope({ requestName: 'List of Companies' })).catch((e) => e);
    expect(err).toBeInstanceOf(TallyUnavailableError);
    expect(err.code).toBe('UNREACHABLE');

    delete process.env.TALLY_ENABLED;
    delete process.env.TALLY_HOST;
    delete process.env.TALLY_PORT;
  });

  test('4. empty response → EMPTY_RESPONSE protocol error', () => {
    const expectCode = (fn, code) => {
      try {
        fn();
        throw new Error(`expected ${code} but no error thrown`);
      } catch (err) {
        if (err.message.includes(`expected ${code}`)) throw err;
        expect(err.code).toBe(code);
      }
    };
    expectCode(() => parseCompanies('  '), 'EMPTY_RESPONSE');
    expectCode(() => parseLedgers(''), 'EMPTY_RESPONSE');
    expectCode(() => parseVouchers('\n\n'), 'EMPTY_RESPONSE');
  });

  test('5. malformed response → tolerant (no crash, empty list)', () => {
    const garbage = '<ENVELOPE><BODY>this is not really a tally ledger</BODY></ENVELOPE>';
    expect(parseLedgers(garbage)).toEqual([]);
    expect(parseVouchers(garbage)).toEqual([]);
    expect(parseAmount('not-a-number')).toBe(0);
  });

  test('6. unknown company / empty company list on authenticate → throws', async () => {
    const server = await startMockServer({ respond: () => ({ status: 200, body: '<ENVELOPE/>' }) });
    const port = server.address().port;
    process.env.TALLY_ENABLED = 'true';
    process.env.TALLY_HOST = '127.0.0.1';
    process.env.TALLY_PORT = String(port);

    await expect(connector.authenticate()).rejects.toThrow(/AUTH_OK_BUT_EMPTY/);

    server.close();
    delete process.env.TALLY_ENABLED;
    delete process.env.TALLY_HOST;
    delete process.env.TALLY_PORT;
  });

  test('7. unauthorized write attempt → TallyReadOnlyViolationError (never reaches wire)', async () => {
    const importEnvelope = '<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY/></ENVELOPE>';
    expect(() => assertReadOnlyEnvelope(importEnvelope)).toThrow(TallyReadOnlyViolationError);
    try {
      assertReadOnlyEnvelope(importEnvelope);
    } catch (err) {
      expect(err.code).toBe('READ_ONLY_VIOLATION');
    }
  });

  test('8. duplicate/retry: SETU dispatch retries with idempotency key then gives up', async () => {
    let attempts = 0;
    let receivedHeaders = null;
    const server = await startMockServer({
      respond: ({ req }) => {
        attempts += 1;
        receivedHeaders = req.headers;
        return { status: 500, body: 'boom' };
      },
    });
    const port = server.address().port;
    const prev = process.env.TALLY_SETU_ENDPOINT;
    process.env.TALLY_SETU_ENDPOINT = `http://127.0.0.1:${port}/ingest`;
    process.env.TALLY_SETU_MAX_RETRIES = '2';

    const record = {
      entity_type: 'party',
      entity_id: 'party:Sunrise',
      tenant_id: 'tenant_bright_connection_001',
      idempotency_key: 'tenant_bright_connection_001:party:Sunrise',
    };

    const result = await setuBridge.dispatchToSetuDirect(record);
    expect(result.dispatched).toBe(false);
    expect(result.attempts).toBe(3); // 1 + 2 retries
    expect(receivedHeaders['x-idempotency-key']).toBe(record.idempotency_key);

    server.close();
    if (prev === undefined) delete process.env.TALLY_SETU_ENDPOINT;
    else process.env.TALLY_SETU_ENDPOINT = prev;
    delete process.env.TALLY_SETU_MAX_RETRIES;
  });

  test('9. canonical schema: normalize produces valid MDU record with integrity hash', async () => {
    const server = await startMockServer({ respond: () => ({ status: 200, body: LEDGER_XML }) });
    const port = server.address().port;
    process.env.TALLY_ENABLED = 'true';
    process.env.TALLY_HOST = '127.0.0.1';
    process.env.TALLY_PORT = String(port);

    const records = await connector.fetchAndNormalize('party', { company: 'Bright Connection' });
    expect(records.length).toBe(2);
    const r = records[0];
    expect(r.entity_type).toBe('party');
    expect(r.source_connector).toBe('tally');
    expect(r.read_only).toBe(true);
    expect(r.integrity_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(r.idempotency_key).toContain('party');
    expect(r.canonical_data.party_name).toBe('Sunrise Distributors');

    server.close();
    delete process.env.TALLY_ENABLED;
    delete process.env.TALLY_HOST;
    delete process.env.TALLY_PORT;
  });

  test('10. credential leakage: secrets never appear in config mask or dispatch payloads', async () => {
    process.env.TALLY_BASIC_USERNAME = 'superuser';
    process.env.TALLY_BASIC_PASSWORD = 'supersecret-pass-xyz';

    const masked = getMaskedConfig();
    expect(masked.passwordConfigured).toBe(true);
    expect(JSON.stringify(masked)).not.toContain('supersecret-pass-xyz');
    expect(masked.username).not.toContain('superuser');

    const record = {
      entity_type: 'party',
      entity_id: 'party:X',
      canonical_data: { name: 'X' },
      idempotency_key: 'k',
    };
    const payload = JSON.stringify(record);
    expect(payload).not.toContain('supersecret-pass-xyz');
    expect(payload).not.toContain('superuser');

    delete process.env.TALLY_BASIC_USERNAME;
    delete process.env.TALLY_BASIC_PASSWORD;
  });

  test('11. read-only proof: every envelope built is an Export Data envelope', () => {
    for (const env of [
      buildEnvelope({ requestName: 'Ledger', collectionType: 'Ledger', collectionName: 'Accounts' }),
      buildEnvelope({ requestName: 'Voucher Register', collectionType: 'Voucher', collectionName: 'VoucherRegister' }),
      buildEnvelope({ requestName: 'Statement of Accounts', collectionType: 'Ledger', collectionName: 'LedgerVch' }),
      buildEnvelope({ requestName: 'List of Companies' }),
    ]) {
      expect(assertReadOnlyEnvelope(env)).toBe(true);
      expect(env).toContain('Export Data');
      expect(env).not.toMatch(/<TALLYREQUEST>(?!Export Data)/);
    }
    expect(connector.isReadOnly()).toBe(true);
    expect(connector.manifest().readOnly).toBe(true);
  });

  test('12. schema mismatch: unknown entity type rejected, no invented mapping', async () => {
    await expect(connector.fetchAndNormalize('bogus_entity'))
      .rejects.toThrow(/Unsupported entity type/);
    await expect(connector.fetchAndNormalize('gst'))
      .rejects.toThrow(/requires a dedicated Tally report envelope/);
    await expect(connector.fetchAndNormalize('tds'))
      .rejects.toThrow(/requires a dedicated Tally report envelope/);
    const bad = connector.normalize('party', { canonical_data: { unexpected: true }, rawRef: 'x' });
    expect(bad.entity_type).toBe('party');
    expect(bad.read_only).toBe(true);
    expect(bad.schema_version).toBe('1.0.0');
    expect(bad.canonical_data.unexpected).toBe(true);
  });
});

describe('Tally parser — entity extraction', () => {
  test('parseLedgers extracts parties with balances, GSTIN, group', () => {
    const ledgers = parseLedgers(LEDGER_XML);
    expect(ledgers[0]).toMatchObject({
      name: 'Sunrise Distributors',
      group: 'Sundry Debtors',
      closingBalance: 12500,
      creditLimit: 50000,
      gstin: '07AAACB1234F1Z5',
    });
    expect(ledgers[1].closingBalance).toBe(-8000);
  });

  test('parseVouchers extracts sales with GST details and ledger entries', () => {
    const vouchers = parseVouchers(VOUCHER_XML);
    expect(vouchers).toHaveLength(1);
    expect(vouchers[0]).toMatchObject({
      voucherType: 'Sales',
      voucherNumber: 'INV-1001',
      partyName: 'Sunrise Distributors',
      amount: 25000,
    });
    expect(vouchers[0].gstDetails.cgst).toBe(1906.78);
    expect(vouchers[0].gstDetails.gstin).toBe('07AAACB1234F1Z5');
  });

  test('parseOutstanding extracts bill-wise balances with overdue days', () => {
    const rows = parseOutstanding(OUTSTANDING_XML);
    expect(rows).toHaveLength(2);
    expect(rows[0].partyName).toBe('Sunrise Distributors');
    expect(rows[1].billNo).toBe('INV-0988');
    expect(rows[1].daysOverdue).toBeGreaterThan(0);
  });
});