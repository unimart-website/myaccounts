import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/admin'
import { BankDetailsForm, NumberSettingForm } from '@/components/SettingsForms'

export default async function SetupPage() {
  await requireAdmin('setup', 'view')
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('admin_get_settings')
  const s = (data ?? {}) as { bank_details?: Record<string, string>; near_expiry_days?: number; inactivity_days?: number }

  return (
    <div className="stack">
      <div>
        <h1>Setup</h1>
        <p className="usage">Platform settings. Plan limits are under Plans and limits.</p>
      </div>
      {error && <div className="alert alert-error">{error.message}</div>}
      <BankDetailsForm initial={s.bank_details ?? {}} />
      <NumberSettingForm
        settingKey="near_expiry_days"
        label="Near expiry period"
        help="A subscription counts as near expiry when it ends within this many days (1 to 90)."
        initial={s.near_expiry_days ?? 7}
      />
      <NumberSettingForm
        settingKey="inactivity_days"
        label="Inactivity period"
        help="Accounts that do not log in for this many days will be flagged for suspension (30 to 365). The automatic check arrives in the next update; the number is saved now."
        initial={s.inactivity_days ?? 90}
      />
    </div>
  )
}
