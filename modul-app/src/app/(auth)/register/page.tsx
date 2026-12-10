import type { Metadata } from 'next'

import { AuthMosaicShell } from '@/components/auth/auth-mosaic-shell'
import { RegisterForm } from '@/components/auth/register-form'

export const metadata: Metadata = {
  title: 'Ingyenes fiók'
}

export default function RegisterPage() {
  return (
    <AuthMosaicShell
      variant="staff"
      title="Ingyenes fiók"
      description="1 bolt · 1 admin · bankkártya nélkül · határidő nélkül"
      homeHref="/login"
      wide
    >
      <RegisterForm />
    </AuthMosaicShell>
  )
}
