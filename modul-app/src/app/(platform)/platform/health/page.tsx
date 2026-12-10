import { redirect } from 'next/navigation'

import { ph } from '@/lib/platform/platform-href-server'

/** Health → Cégek lista. */
export default async function PlatformHealthRedirect() {
  redirect(await ph('/tenants'))
}
