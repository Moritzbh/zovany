import { prisma } from '@/lib/prisma';
import { sendBatchEmails, BASE_URL } from '@/lib/email';
import { campaignEmail } from '@/lib/email-templates/campaign';
import crypto from 'crypto';

export async function sendCampaign(campaignId: string) {
  const campaign = await prisma.emailCampaign.findUnique({
    where: { id: campaignId },
    include: { list: true },
  });
  if (!campaign || campaign.status === 'sent') throw new Error('Kampagne nicht gefunden oder bereits gesendet');

  // Update status to sending
  await prisma.emailCampaign.update({ where: { id: campaignId }, data: { status: 'sending' } });

  try {
    // Get recipients: verified + active contacts from target list (or all verified if no list)
    let contacts;
    if (campaign.listId) {
      contacts = await prisma.contact.findMany({
        where: {
          emailVerified: true,
          status: 'active',
          lists: { some: { listId: campaign.listId } },
        },
        select: { id: true, email: true, firstName: true },
      });
    } else {
      contacts = await prisma.contact.findMany({
        where: { emailVerified: true, status: 'active' },
        select: { id: true, email: true, firstName: true },
      });
    }

    // Build emails with personalized unsubscribe links
    const emails = contacts.map(contact => {
      const unsubToken = crypto.createHash('sha256').update(contact.id + contact.email).digest('hex');
      const unsubscribeUrl = `${BASE_URL}/api/public/unsubscribe?email=${encodeURIComponent(contact.email)}&token=${unsubToken}`;
      const html = campaignEmail({
        content: campaign.content || '',
        unsubscribeUrl,
        firstName: contact.firstName,
      });
      return { to: contact.email, subject: campaign.subject || campaign.name, html };
    });

    await sendBatchEmails(emails);

    await prisma.emailCampaign.update({
      where: { id: campaignId },
      data: { status: 'sent', sentAt: new Date(), recipientCount: contacts.length },
    });
  } catch (error) {
    await prisma.emailCampaign.update({ where: { id: campaignId }, data: { status: 'failed' } });
    throw error;
  }
}
