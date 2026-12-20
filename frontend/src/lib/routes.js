// Where each role lives, and how the links inside API notifications map to
// front-end routes (the back-end sends paths such as /tasks/12 or /rider/record).

export function basePath(user) {
  if (!user) return '';
  if (user.role === 'ADMIN') return '/admin';
  if (user.role === 'NGO') return '/ngo';
  if (user.role === 'VOLUNTEER') return '/rider';
  return user.donorType === 'MARQUEE_CATERER' ? '/caterer' : '/restaurant';
}

export function resolveNotificationLink(link, user) {
  const base = basePath(user);
  if (!link || !user) return null;
  const rules = [
    [/^\/admin\/verifications$/, () => '/admin/approvals'],
    [/^\/admin\/reports(\/\d+)?$/, () => '/admin/reports'],
    [/^\/admin\/tasks\/(\d+)$/, (m) => `/admin/tasks/${m[1]}`],
    [/^\/organisation\/riders$/, () => `${base}/riders`],
    [/^\/rider\/applications$/, () => '/rider/organisations'],
    [/^\/rider\/record$/, () => '/rider/record'],
    [/^\/rider\/earnings$/, () => '/rider/earnings'],
    [/^\/rider\/organisations$/, () => '/rider/organisations'],
    [/^\/volunteer\/tasks$/, () => '/rider/available'],
    [/^\/(?:volunteer\/|ngo\/)?tasks\/(\d+)$/, (m) => `${base}/tasks/${m[1]}`],
    [/^\/allocations\/(\d+)$/, (m) => `${base}/offers/${m[1]}`],
    [/^\/ngo\/offers\/(\d+)$/, (m) => `${base}/offers/${m[1]}`],
    [/^\/ngo\/requests\/(\d+)$/, (m) => `${base}/requests/${m[1]}`],
    [/^\/(?:donor\/)?listings\/(\d+)$/, (m) => (user.role === 'NGO' ? `/ngo/food/${m[1]}` : `${base}/listings/${m[1]}`)],
  ];
  for (const [pattern, to] of rules) {
    const match = link.match(pattern);
    if (match) {
      const target = to(match);
      // Riders have no offer or listing pages of their own
      if (user.role === 'VOLUNTEER' && /^\/rider\/(offers|listings|requests)\//.test(target)) return '/rider/tasks';
      return target;
    }
  }
  return null;
}
