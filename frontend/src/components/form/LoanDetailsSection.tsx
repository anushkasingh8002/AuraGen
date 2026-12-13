import { FormData } from '../../types/form.types'
import { InputField, SelectField, TextareaField, FormSection } from '../ui'
import { LOAN_TYPES, LOAN_TERMS, COLLATERAL_TYPES } from '../../lib/formSchemaOptions'

interface Props {
  data: FormData['loan']
  errors: Record<string, string>
  onChange: (field: keyof FormData['loan'], value: string) => void
}

export default function LoanDetailsSection({ data, errors, onChange }: Props) {
  const hasCollateral = data.collateral && data.collateral !== 'none'

  return (
    <FormSection
      title="Loan Details"
      description="Tell us about the loan you are applying for"
      icon="🏦"
    >
      <SelectField
        id="loanType"
        label="Loan Type" required value={data.loanType}
        onChange={(e) => onChange('loanType', e.target.value)}
        options={LOAN_TYPES} placeholder="Select loan type"
        error={errors['loan.loanType']}
      />
      <InputField
        id="loanAmount"
        label="Loan Amount ($)" required type="number" value={data.loanAmount}
        onChange={(e) => onChange('loanAmount', e.target.value)}
        placeholder="25000" min={1000}
        error={errors['loan.loanAmount']}
      />
      <SelectField
        id="loanTerm"
        label="Repayment Term" required value={data.loanTerm}
        onChange={(e) => onChange('loanTerm', e.target.value)}
        options={LOAN_TERMS} placeholder="Select term"
        error={errors['loan.loanTerm']}
      />
      <SelectField
        id="collateral"
        label="Collateral" value={data.collateral}
        onChange={(e) => onChange('collateral', e.target.value)}
        options={COLLATERAL_TYPES} placeholder="Select collateral type"
      />
      {hasCollateral && (
        <InputField
          id="collateralValue"
          label="Estimated Collateral Value ($)" type="number" value={data.collateralValue}
          onChange={(e) => onChange('collateralValue', e.target.value)}
          placeholder="50000"
        />
      )}
      <InputField
        id="existingDebts"
        label="Existing Monthly Debt Payments ($)" type="number" value={data.existingDebts}
        onChange={(e) => onChange('existingDebts', e.target.value)}
        placeholder="800" hint="Total of all current loan and credit card payments"
      />
      <TextareaField
        id="purpose"
        label="Purpose of Loan" required value={data.purpose}
        onChange={(e) => onChange('purpose', e.target.value)}
        placeholder="Describe how you plan to use this loan..."
        error={errors['loan.purpose']}
        className="md:col-span-2"
      />
    </FormSection>
  )
}
