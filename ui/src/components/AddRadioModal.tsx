import { useEffect, useState } from "preact/hooks";
import type { DaemonState } from "../hooks/useDaemonSocket";
import { ModalDialog } from "./Overlay";
import {
  RadioProfileForm,
  type RadioProfileInitialValues,
} from "./RadioProfileForm";

interface Props {
  isOpen: boolean;
  daemon: DaemonState;
  initialValues?: RadioProfileInitialValues;
  onClose: () => void;
  onCreated?: (radioId: string | null) => void;
}

export function AddRadioModal({
  isOpen,
  daemon,
  initialValues,
  onClose,
  onCreated,
}: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      setSubmitting(false);
    }
  }, [isOpen, initialValues]);

  if (!isOpen) return null;

  const handleSubmit = async (payload: Record<string, unknown>) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const ack = await daemon.sendCommand("radio.create_profile", payload);
      if (ack.status === "ok") {
        const res = ack.result as {
          profile?: { radio_id?: string };
        } | null;
        onClose();
        onCreated?.(res?.profile?.radio_id ?? null);
      } else {
        setFeedback({
          ok: false,
          text: `${ack.error_code ?? "ERR"}: ${ack.error_message ?? "Rejected"}`,
        });
      }
    } catch (err) {
      setFeedback({ ok: false, text: String(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      title="Add Transceiver Profile"
      subtitle="Bind USB serial CAT, Hamlib rig model, and audio interface"
      onClose={onClose}
      testId="add-radio-modal"
    >
      <RadioProfileForm
        mode="create"
        initialValues={initialValues}
        hamlibModels={daemon.hamlibModels}
        usbDevices={daemon.usbDevices}
        audioDevices={daemon.audioDevices}
        submitting={submitting}
        feedback={feedback}
        onSubmit={handleSubmit}
        testId="create-radio-form"
      />
    </ModalDialog>
  );
}
