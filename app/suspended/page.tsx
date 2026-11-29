import AuthCard from '@/components/AuthCard'
import SignOutButton from '@/components/SignOutButton'

export default function SuspendedPage() {
  return (
    <AuthCard
      title="Account unavailable"
      subtitle="Your account is currently suspended or restricted. Your data is safe and has not been deleted. Contact support to get access again."
    >
      <SignOutButton />
    </AuthCard>
  )
}
