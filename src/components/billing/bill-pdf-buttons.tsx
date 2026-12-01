import React, { useMemo, useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { billFileName, canSharePdf, createBillPdf, saveBlob, sharePdf } from '@/lib/bill-pdf';
import type { BillFormat } from './bill-document';

/** "Download PDF" (+ "Share" where the device supports it) for a bill — works on mobile too. */
export const BillPdfButtons: React.FC<{
  invoice: any;
  shop: any;
  format: BillFormat;
  mono?: boolean;
  disabled?: boolean;
}> = ({ invoice, shop, format, mono, disabled }) => {
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const shareable = useMemo(canSharePdf, []);

  const run = async (mode: 'download' | 'share') => {
    if (!invoice) return;
    setBusy(mode);
    try {
      const blob = await createBillPdf({ invoice, shop, format, mono });
      const name = billFileName(invoice);
      if (mode === 'share') {
        await sharePdf(blob, name, `Bill ${invoice.invoiceNumber || ''}`.trim());
      } else {
        saveBlob(blob, name);
        toast.success('Bill downloaded', name);
      }
    } catch (err: any) {
      toast.error(mode === 'share' ? 'Could not share the bill' : 'Could not download the bill', err?.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button variant="secondary" onClick={() => run('download')} isLoading={busy === 'download'} disabled={disabled || !!busy}>
        <Download /> Download PDF
      </Button>
      {shareable && (
        <Button variant="secondary" onClick={() => run('share')} isLoading={busy === 'share'} disabled={disabled || !!busy}>
          <Share2 /> Share
        </Button>
      )}
    </>
  );
};
