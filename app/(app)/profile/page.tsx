import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import ProfileForm from '@/components/ProfileForm'

export default async function ProfilePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name,email')
    .eq('id', user.id)
    .single()

  return (
    <>
      <div className="page-head">
        <h1>Your profile</h1>
      </div>
      <ProfileForm userId={user.id} email={profile?.email ?? user.email ?? ''} fullName={profile?.full_name ?? ''} />
    </>
  )
}
