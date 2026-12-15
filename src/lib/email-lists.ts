import { prisma } from '@/lib/prisma';

export interface SystemList {
  id: string;
  name: string;
  description: string;
  listType: 'system';
  isSystem: true;
  memberCount: number;
}

export async function getSystemLists(): Promise<SystemList[]> {
  const [all, customers, nonCustomers, unverified] = await Promise.all([
    prisma.contact.count({ where: { emailVerified: true, status: 'active' } }),
    prisma.contact.count({ where: { emailVerified: true, status: 'active', contactType: 'customer' } }),
    prisma.contact.count({ where: { emailVerified: true, status: 'active', contactType: { not: 'customer' } } }),
    prisma.contact.count({ where: { emailVerified: false } }),
  ]);

  return [
    { id: 'system-all', name: 'Alle Kontakte', description: 'Alle verifizierten, aktiven Kontakte', listType: 'system', isSystem: true, memberCount: all },
    { id: 'system-customers', name: 'Kunden', description: 'Zahlende Agenturen', listType: 'system', isSystem: true, memberCount: customers },
    { id: 'system-non-customers', name: 'Nicht-Kunden', description: 'Newsletter, Leads, Beta, Waitlist', listType: 'system', isSystem: true, memberCount: nonCustomers },
    { id: 'system-unverified', name: 'Unbestätigt', description: 'Warten auf Double-Opt-In', listType: 'system', isSystem: true, memberCount: unverified },
  ];
}
