import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { countOf } from "@/lib/queues";

interface PurgeDialogProps {
  pending: number;
  purging: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function PurgeDialog({ pending, purging, onClose, onConfirm }: PurgeDialogProps) {
  return (
    <Modal isOpen onClose={onClose} title={`Purge ${countOf(pending)}?`} maxWidth="md">
      <p className="text-sm text-ink-muted">
        Every pending failed task, in all workspaces, is marked as purged and can no longer be replayed. This cannot be
        undone.
      </p>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onClose}>
          Keep them
        </Button>
        <Button variant="danger" size="sm" isLoading={purging} onClick={onConfirm}>
          Purge
        </Button>
      </div>
    </Modal>
  );
}
