import { FormData } from '../types/form.types'
import {
  SchemaOption,
  US_STATES,
  MARITAL_STATUS,
  EMPLOYMENT_STATUS,
  LOAN_TYPES,
  LOAN_TERMS,
  COLLATERAL_TYPES,
} from './formSchemaOptions'

export interface FormSchemaField {
  id: string
  label: string
  type: 'text' | 'number' | 'email' | 'tel' | 'date' | 'password' | 'select' | 'textarea'
  required?: boolean
  options?: SchemaOption[]
  sensitive?: boolean
}

export interface FormSchemaSection {
  id: string
  title: string
  fields: FormSchemaField[]
}

export interface FormSchema {
  formId: string
  title: string
  fields: FormSchemaField[]
  sections: FormSchemaSection[]
}

export interface SafeSnapshotPayload {
  requestId: string
  schema: FormSchema
  values: Record<string, string>
}

// Mirrors server/agent/mask.js SENSITIVE_ID_PATTERNS plus client financial/PII fields.
const SENSITIVE_ID_PATTERNS = [
  'pan',
  'aadhaar',
  'ssn',
  'account',
  'ifsc',
  'card',
  'cvv',
  'password',
  'otp',
  'passport',
  'license',
  'iban',
  'swift',
  'routing',
  'tin',
  'ein',
  'pin',
  'secret',
  'token',
]

const CLIENT_SENSITIVE_PATTERNS = ['dateofbirth', 'monthlyincome', 'otherincome', 'balance', 'value', 'debt']

/**
 * Returns true when a field ID matches server sensitivity patterns or client
 * financial/PII designations (dateOfBirth, incomes, balances, values, debts).
 */
export function isSensitiveFieldId(fieldId: string): boolean {
  if (!fieldId) return false
  const normalized = fieldId.toLowerCase()
  return (
    SENSITIVE_ID_PATTERNS.some((pattern) => normalized.includes(pattern)) ||
    CLIENT_SENSITIVE_PATTERNS.some((pattern) => normalized.includes(pattern))
  )
}

function fieldDef(
  field: Omit<FormSchemaField, 'sensitive'> & { sensitive?: boolean }
): FormSchemaField {
  const sensitive = field.sensitive ?? isSensitiveFieldId(field.id)
  return {
    id: field.id,
    label: field.label,
    type: field.type,
    ...(field.required ? { required: true } : {}),
    ...(field.options ? { options: field.options.map((opt) => ({ ...opt })) } : {}),
    ...(sensitive ? { sensitive: true } : {}),
  }
}

const STATIC_SECTIONS: FormSchemaSection[] = [
  {
    id: 'personal',
    title: 'Personal Information',
    fields: [
      fieldDef({ id: 'firstName', label: 'First Name', type: 'text', required: true }),
      fieldDef({ id: 'lastName', label: 'Last Name', type: 'text', required: true }),
      fieldDef({ id: 'dateOfBirth', label: 'Date of Birth', type: 'date', required: true }),
      fieldDef({ id: 'ssn', label: 'Social Security Number', type: 'password', required: true, sensitive: true }),
      fieldDef({ id: 'email', label: 'Email Address', type: 'email', required: true }),
      fieldDef({ id: 'phone', label: 'Phone Number', type: 'tel', required: true }),
      fieldDef({ id: 'address', label: 'Street Address', type: 'text', required: true }),
      fieldDef({ id: 'city', label: 'City', type: 'text', required: true }),
      fieldDef({ id: 'state', label: 'State', type: 'select', required: true, options: US_STATES }),
      fieldDef({ id: 'zipCode', label: 'ZIP Code', type: 'text', required: true }),
      fieldDef({ id: 'maritalStatus', label: 'Marital Status', type: 'select', options: MARITAL_STATUS }),
      fieldDef({ id: 'dependents', label: 'Number of Dependents', type: 'number' }),
    ],
  },
  {
    id: 'employment',
    title: 'Employment & Income',
    fields: [
      fieldDef({ id: 'employmentStatus', label: 'Employment Status', type: 'select', required: true, options: EMPLOYMENT_STATUS }),
      fieldDef({ id: 'employerName', label: 'Employer Name', type: 'text' }),
      fieldDef({ id: 'jobTitle', label: 'Job Title', type: 'text' }),
      fieldDef({ id: 'yearsEmployed', label: 'Years at Current Employer', type: 'number' }),
      fieldDef({ id: 'monthlyIncome', label: 'Gross Monthly Income ($)', type: 'number', required: true }),
      fieldDef({ id: 'otherIncome', label: 'Other Monthly Income ($)', type: 'number' }),
      fieldDef({ id: 'otherIncomeSource', label: 'Source of Other Income', type: 'text' }),
    ],
  },
  {
    id: 'loan',
    title: 'Loan Details',
    fields: [
      fieldDef({ id: 'loanType', label: 'Loan Type', type: 'select', required: true, options: LOAN_TYPES }),
      fieldDef({ id: 'loanAmount', label: 'Loan Amount ($)', type: 'number', required: true }),
      fieldDef({ id: 'loanTerm', label: 'Repayment Term', type: 'select', required: true, options: LOAN_TERMS }),
      fieldDef({ id: 'collateral', label: 'Collateral', type: 'select', options: COLLATERAL_TYPES }),
      fieldDef({ id: 'collateralValue', label: 'Estimated Collateral Value ($)', type: 'number' }),
      fieldDef({ id: 'existingDebts', label: 'Existing Monthly Debt Payments ($)', type: 'number' }),
      fieldDef({ id: 'purpose', label: 'Purpose of Loan', type: 'textarea', required: true }),
    ],
  },
  {
    id: 'assets',
    title: 'Assets & Liabilities',
    fields: [
      fieldDef({ id: 'checkingBalance', label: 'Checking Account Balance ($)', type: 'number' }),
      fieldDef({ id: 'savingsBalance', label: 'Savings Account Balance ($)', type: 'number' }),
      fieldDef({ id: 'investmentValue', label: 'Investment Portfolio Value ($)', type: 'number' }),
      fieldDef({ id: 'propertyValue', label: 'Real Estate Value ($)', type: 'number' }),
      fieldDef({ id: 'vehicleValue', label: 'Vehicle Value ($)', type: 'number' }),
      fieldDef({ id: 'creditCardDebt', label: 'Credit Card Debt ($)', type: 'number' }),
      fieldDef({ id: 'studentLoanDebt', label: 'Student Loan Balance ($)', type: 'number' }),
      fieldDef({ id: 'mortgageBalance', label: 'Mortgage Balance ($)', type: 'number' }),
      fieldDef({ id: 'otherLiabilities', label: 'Other Liabilities ($)', type: 'number' }),
    ],
  },
]

/**
 * Flattens the nested FormData structure into a unified key-value object
 * for local wizard rendering and state synchronization while preserving values.
 */
export function flattenFormData(formData: FormData): Record<string, string> {
  const flat: Record<string, string> = {}

  // Personal
  Object.entries(formData.personal).forEach(([key, val]) => {
    flat[key] = String(val || '')
  })
  // Synthesize fullName if firstName/lastName exist
  const first = formData.personal.firstName || ''
  const last = formData.personal.lastName || ''
  flat.fullName = [first, last].filter(Boolean).join(' ')

  // Employment
  Object.entries(formData.employment).forEach(([key, val]) => {
    flat[key] = String(val || '')
  })

  // Loan
  Object.entries(formData.loan).forEach(([key, val]) => {
    flat[key] = String(val || '')
  })

  // Assets & Liabilities
  Object.entries(formData.assets).forEach(([key, val]) => {
    flat[key] = String(val || '')
  })

  return flat
}

/**
 * Immutably merges flat values from a simplified wizard back into the master FormData state.
 * Guaranteed to preserve previously entered values in sections not touched by the simplified UI.
 */
export function mergeFlatIntoFormData(
  current: FormData,
  flatUpdates: Record<string, string | boolean | undefined>
): FormData {
  const next: FormData = {
    personal: { ...current.personal },
    employment: { ...current.employment },
    loan: { ...current.loan },
    assets: { ...current.assets },
    agreeToTerms: current.agreeToTerms,
    agreeToCredit: current.agreeToCredit,
  }

  // Handle fullName decomposition if updated
  if (typeof flatUpdates.fullName === 'string' && flatUpdates.fullName.trim() !== '') {
    const parts = flatUpdates.fullName.trim().split(/\s+/)
    next.personal.firstName = parts[0] || ''
    next.personal.lastName = parts.slice(1).join(' ') || next.personal.lastName || ''
  }

  // Map each incoming update to its target section
  Object.entries(flatUpdates).forEach(([key, value]) => {
    if (value === undefined || key === 'fullName') return

    const strVal = String(value)

    if (key in next.personal) {
      (next.personal as unknown as Record<string, string>)[key] = strVal
    } else if (key in next.employment) {
      (next.employment as unknown as Record<string, string>)[key] = strVal
    } else if (key in next.loan) {
      (next.loan as unknown as Record<string, string>)[key] = strVal
    } else if (key in next.assets) {
      (next.assets as unknown as Record<string, string>)[key] = strVal
    } else if (key === 'agreeToTerms') {
      next.agreeToTerms = Boolean(value)
    } else if (key === 'agreeToCredit') {
      next.agreeToCredit = Boolean(value)
    }
  })

  return next
}

/**
 * Builds the static form schema descriptor used for AI DOM snapshot requests.
 * Exposes a flat top-level `fields` array expected by the backend while keeping
 * nested `sections` for backward compatibility, and never embeds typed values.
 */
export function buildFormSchema(): FormSchema {
  const sections: FormSchemaSection[] = STATIC_SECTIONS.map((section) => ({
    id: section.id,
    title: section.title,
    fields: section.fields.map((field) => ({
      ...field,
      ...(field.options ? { options: field.options.map((opt) => ({ ...opt })) } : {}),
    })),
  }))

  return {
    formId: 'loan-application-v1',
    title: 'Comprehensive Financial Loan Application',
    fields: sections.flatMap((section) => section.fields),
    sections,
  }
}

/**
 * Builds the redacted `snapshot:response` payload for the backend.
 * Masks sensitive fields with "[MASKED]" without mutating local form state.
 */
export function buildSafeSnapshot(
  requestId: string,
  formData: FormData
): SafeSnapshotPayload {
  const schema = buildFormSchema()
  const sensitiveIds = new Set(
    schema.fields.filter((field) => field.sensitive).map((field) => field.id)
  )

  const rawValues = flattenFormData(formData)
  const maskedValues: Record<string, string> = {}

  for (const [key, val] of Object.entries(rawValues)) {
    const isSensitive = sensitiveIds.has(key) || isSensitiveFieldId(key)
    maskedValues[key] = isSensitive && val !== '' ? '[MASKED]' : val
  }

  return {
    requestId,
    schema,
    values: maskedValues,
  }
}
