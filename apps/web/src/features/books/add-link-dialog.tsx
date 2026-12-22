import { Link2 } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { BOOKMARK_URL_MAX } from '@qg/shared';
import { FormError } from '@/components/form-error';
import { QGSaving } from '@/components/qg-motion';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAddBookFromLink } from './api';

/** «Da un link»: the address of a PDF, downloaded by the server into «Libri». */
export function AddLinkDialog() {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const add = useAddBookFromLink();

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (add.isPending) return;
    add.mutate(link.trim(), {
      onSuccess: ({ title }) => {
        setOpen(false);
        setLink('');
        toast.success(`«${title}» è tra i tuoi libri.`);
      },
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && !add.isPending) add.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <Link2 aria-hidden />
          Da un link
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Aggiungi da un link</DialogTitle>
          <DialogDescription>
            Incolla il link diretto a un PDF, fino a 100 MB: opere senza più copyright, dispense,
            manuali o file tuoi.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor={id}>Link al PDF</Label>
            <Input
              id={id}
              type="url"
              inputMode="url"
              placeholder="https://…"
              value={link}
              maxLength={BOOKMARK_URL_MAX}
              onChange={(event) => setLink(event.target.value)}
              required
            />
          </div>
          <FormError error={add.error} />
          <DialogFooter>
            <Button type="submit" disabled={link.trim() === '' || add.isPending}>
              {add.isPending && <QGSaving />}
              {add.isPending ? 'Scarico il PDF…' : 'Aggiungi ai libri'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
