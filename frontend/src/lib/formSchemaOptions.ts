export interface SchemaOption {
  value: string
  label: string
}

export const US_STATES: SchemaOption[] = [
  { value: 'AL', label: 'Alabama' },
  { value: 'AK', label: 'Alaska' },
  { value: 'AZ', label: 'Arizona' },
  { value: 'CA', label: 'California' },
  { value: 'CO', label: 'Colorado' },
  { value: 'FL', label: 'Florida' },
  { value: 'GA', label: 'Georgia' },
  { value: 'IL', label: 'Illinois' },
  { value: 'MA', label: 'Massachusetts' },
  { value: 'MI', label: 'Michigan' },
  { value: 'NJ', label: 'New Jersey' },
  { value: 'NY', label: 'New York' },
  { value: 'OH', label: 'Ohio' },
  { value: 'PA', label: 'Pennsylvania' },
  { value: 'TX', label: 'Texas' },
  { value: 'WA', label: 'Washington' },
  { value: 'Other', label: 'Other' },
]

export const MARITAL_STATUS: SchemaOption[] = [
  { value: 'single', label: 'Single' },
  { value: 'married', label: 'Married' },
  { value: 'divorced', label: 'Divorced' },
  { value: 'widowed', label: 'Widowed' },
]

export const EMPLOYMENT_STATUS: SchemaOption[] = [
  { value: 'full-time', label: 'Full-Time Employed' },
  { value: 'part-time', label: 'Part-Time Employed' },
  { value: 'self-employed', label: 'Self-Employed' },
  { value: 'unemployed', label: 'Unemployed' },
  { value: 'retired', label: 'Retired' },
  { value: 'student', label: 'Student' },
]

export const LOAN_TYPES: SchemaOption[] = [
  { value: 'personal', label: 'Personal Loan' },
  { value: 'home', label: 'Home Mortgage' },
  { value: 'auto', label: 'Auto Loan' },
  { value: 'business', label: 'Business Loan' },
  { value: 'student', label: 'Student Loan' },
  { value: 'refinance', label: 'Refinance' },
]

export const LOAN_TERMS: SchemaOption[] = [
  { value: '12', label: '12 months (1 year)' },
  { value: '24', label: '24 months (2 years)' },
  { value: '36', label: '36 months (3 years)' },
  { value: '60', label: '60 months (5 years)' },
  { value: '84', label: '84 months (7 years)' },
  { value: '120', label: '120 months (10 years)' },
  { value: '180', label: '180 months (15 years)' },
  { value: '360', label: '360 months (30 years)' },
]

export const COLLATERAL_TYPES: SchemaOption[] = [
  { value: 'none', label: 'None (Unsecured)' },
  { value: 'property', label: 'Real Estate / Property' },
  { value: 'vehicle', label: 'Vehicle' },
  { value: 'savings', label: 'Savings Account' },
  { value: 'other', label: 'Other Assets' },
]
