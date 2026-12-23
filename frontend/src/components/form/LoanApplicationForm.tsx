
import { FormStateReturn } from '../../hooks/useFormState'
import { StepIndicator, Button } from '../ui'
import PersonalInfoSection from './PersonalInfoSection'
import EmploymentSection from './EmploymentSection'
import LoanDetailsSection from './LoanDetailsSection'
import AssetsLiabilitiesSection from './AssetsLiabilitiesSection'
import ReviewSection from './ReviewSection'

const STEPS = [
  { id: 1, label: 'Personal' },
  { id: 2, label: 'Employment' },
  { id: 3, label: 'Loan Details' },
  { id: 4, label: 'Assets' },
  { id: 5, label: 'Review' },
]

type Props = FormStateReturn
type LoanApplicationFormProps = Props & { onSubmit?: () => void }

export default function LoanApplicationForm({
  formData,
  errors,
  currentStep,
  updateField,
  updateTopLevel,
  nextStep,
  prevStep,
  goToStep,
  onSubmit,
}: LoanApplicationFormProps) {
  const steps = STEPS.map((s) => ({
    ...s,
    completed: s.id < currentStep,
    active: s.id === currentStep,
  }))

  return (
    <div className="space-y-6">
      {/* Application Heading */}
      <div className="mb-6">
        <div className="mb-2 flex items-center gap-2">
          <span className="rounded-md border border-teal-400/20 bg-teal-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-widest text-teal-300">
            AI-powered experience
          </span>
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-white">
          Loan Application
        </h1>

        <p className="mt-2 text-sm text-slate-300">
          Complete each section to submit your application securely.
        </p>
      </div>

      {/* Application Progress */}
      <div className="rounded-2xl border border-white/10 bg-[#111C2D] p-4 shadow-lg">
        <StepIndicator
          steps={steps}
          onStepClick={goToStep}
        />
      </div>

      {/* Form Sections */}
      <div className="min-h-[400px]">
        {currentStep === 1 && (
          <PersonalInfoSection
            data={formData.personal}
            errors={errors}
            onChange={(field, value) =>
              updateField('personal', field, value)
            }
          />
        )}

        {currentStep === 2 && (
          <EmploymentSection
            data={formData.employment}
            errors={errors}
            onChange={(field, value) =>
              updateField('employment', field, value)
            }
          />
        )}

        {currentStep === 3 && (
          <LoanDetailsSection
            data={formData.loan}
            errors={errors}
            onChange={(field, value) =>
              updateField('loan', field, value)
            }
          />
        )}

        {currentStep === 4 && (
          <AssetsLiabilitiesSection
            data={formData.assets}
            errors={errors}
            onChange={(field, value) =>
              updateField('assets', field, value)
            }
          />
        )}

        {currentStep === 5 && (
          <ReviewSection
            formData={formData}
            onAgreeToTerms={(val) =>
              updateTopLevel('agreeToTerms', val)
            }
            onAgreeToCredit={(val) =>
              updateTopLevel('agreeToCredit', val)
            }
          />
        )}
      </div>

      {/* Navigation Buttons */}
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#111C2D] p-4">
        <Button
          variant="secondary"
          onClick={prevStep}
          disabled={currentStep === 1}
        >
          ← Previous
        </Button>

        {currentStep < 5 ? (
          <Button onClick={nextStep}>
            Continue →
          </Button>
        ) : (
          <Button
            onClick={onSubmit}
            disabled={
              !formData.agreeToTerms ||
              !formData.agreeToCredit
            }
          >
            Submit Application ✓
          </Button>
        )}
      </div>
    </div>
  )
}
