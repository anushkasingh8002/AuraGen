import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const entryPoint = path.resolve(__dirname, '../src/lib/formDataBridge.ts')

const bundled = await build({
  entryPoints: [entryPoint],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'neutral',
})

const moduleCode = bundled.outputFiles[0].text
const mod = await import(`data:text/javascript;base64,${Buffer.from(moduleCode).toString('base64')}`)

const { buildSafeSnapshot, flattenFormData, isSensitiveFieldId } = mod

const sampleFormData = {
  personal: {
    firstName: 'Alice',
    lastName: 'Wonderland',
    dateOfBirth: '1991-04-12',
    ssn: '999-88-7777',
    email: 'alice@example.com',
    phone: '555-0199',
    address: '742 Evergreen Terrace',
    city: 'Springfield',
    state: 'CA',
    zipCode: '90210',
    maritalStatus: 'single',
    dependents: '1',
  },
  employment: {
    employmentStatus: 'full-time',
    employerName: 'SecretEmployer',
    jobTitle: 'Staff Engineer',
    yearsEmployed: '6',
    monthlyIncome: '98765',
    otherIncome: '1234',
    otherIncomeSource: 'Dividends',
  },
  loan: {
    loanType: 'personal',
    loanAmount: '25000',
    loanTerm: '36',
    purpose: 'Home Improvement',
    collateral: 'vehicle',
    collateralValue: '35000',
    existingDebts: '1111',
  },
  assets: {
    checkingBalance: '54321',
    savingsBalance: '65432',
    investmentValue: '76543',
    propertyValue: '450000',
    vehicleValue: '28000',
    creditCardDebt: '2222',
    studentLoanDebt: '33333',
    mortgageBalance: '250000',
    otherLiabilities: '500',
  },
  agreeToTerms: true,
  agreeToCredit: true,
}

const snapshot = buildSafeSnapshot('req-test-001', sampleFormData)

assert.equal(snapshot.requestId, 'req-test-001')
assert.ok(Array.isArray(snapshot.schema.fields))
assert.equal(snapshot.schema.fields.length, 35)
assert.ok(Array.isArray(snapshot.schema.sections))

const expectedSensitiveIds = [
  'dateOfBirth',
  'ssn',
  'monthlyIncome',
  'otherIncome',
  'collateralValue',
  'existingDebts',
  'checkingBalance',
  'savingsBalance',
  'investmentValue',
  'propertyValue',
  'vehicleValue',
  'creditCardDebt',
  'studentLoanDebt',
  'mortgageBalance',
]

for (const fieldId of expectedSensitiveIds) {
  const field = snapshot.schema.fields.find((f) => f.id === fieldId)
  assert.ok(field, `Missing field ${fieldId}`)
  assert.equal(field.sensitive, true, `Expected ${fieldId} to have sensitive: true`)
  assert.equal(snapshot.values[fieldId], '[MASKED]', `Expected ${fieldId} value to be [MASKED]`)
  assert.equal(isSensitiveFieldId(fieldId), true)
}

const serialized = JSON.stringify(snapshot)
assert.equal(serialized.includes('999-88-7777'), false, 'SSN leaked into outgoing snapshot')
assert.equal(serialized.includes('98765'), false, 'monthlyIncome leaked into outgoing snapshot')
assert.equal(serialized.includes('1991-04-12'), false, 'dateOfBirth leaked into outgoing snapshot')
assert.equal(serialized.includes('54321'), false, 'checkingBalance leaked into outgoing snapshot')
assert.equal(serialized.includes('2222'), false, 'creditCardDebt leaked into outgoing snapshot')

const serializedSchema = JSON.stringify(snapshot.schema)
assert.equal(serializedSchema.includes('Alice'), false)
assert.equal(serializedSchema.includes('SecretEmployer'), false)
assert.equal(serializedSchema.includes('742 Evergreen Terrace'), false)

const localFlat = flattenFormData(sampleFormData)
assert.equal(localFlat.ssn, '999-88-7777')
assert.equal(localFlat.monthlyIncome, '98765')
assert.equal(localFlat.firstName, 'Alice')

const emptySensitive = buildSafeSnapshot('req-test-002', {
  ...sampleFormData,
  personal: { ...sampleFormData.personal, ssn: '' },
  employment: { ...sampleFormData.employment, monthlyIncome: '' },
})
assert.equal(emptySensitive.values.ssn, '')
assert.equal(emptySensitive.values.monthlyIncome, '')
