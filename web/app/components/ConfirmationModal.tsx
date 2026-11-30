import { motion, AnimatePresence } from 'framer-motion';

interface ConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
}

export function ConfirmationModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
}: ConfirmationModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.dialog
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="modal modal-open"
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: "spring", duration: 0.5 }}
            className="modal-box bg-base-200 border border-base-300"
          >
            <h3 className="font-bold text-lg text-primary">{title}</h3>
            <p className="py-4 text-base-content/80">{message}</p>
            <div className="modal-action">
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="btn btn-ghost"
                onClick={onClose}
              >
                Annulla
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="btn btn-error"
                onClick={onConfirm}
              >
                Conferma
              </motion.button>
            </div>
          </motion.div>
          <form method="dialog" className="modal-backdrop">
            <button onClick={onClose}>Chiudi</button>
          </form>
        </motion.dialog>
      )}
    </AnimatePresence>
  );
}