"use client";

import * as React from 'react';

interface DialogProps {
  children: React.ReactNode;
}

interface DialogRootProps extends DialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface DialogContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const DialogContext = React.createContext<DialogContextValue | undefined>(undefined);

export function Dialog({ children, open: controlledOpen, onOpenChange }: DialogRootProps) {
  const isControlled = typeof controlledOpen === 'boolean';
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const open = isControlled ? (controlledOpen as boolean) : uncontrolledOpen;

  const setOpen = (value: boolean) => {
    if (!isControlled) {
      setUncontrolledOpen(value);
    }
    onOpenChange?.(value);
  };

  return (
    <DialogContext.Provider value={{ open, setOpen }}>
      {children}
    </DialogContext.Provider>
  );
}

export function DialogTrigger({ asChild, children }: { asChild?: boolean; children: React.ReactElement }) {
  const context = React.useContext(DialogContext);
  if (!context) throw new Error('DialogTrigger must be used within Dialog');

  const trigger = React.cloneElement(children, {
    onClick: () => context.setOpen(true),
  });

  return asChild ? trigger : <button onClick={() => context.setOpen(true)}>{children}</button>;
}

export function DialogContent({ children }: DialogProps) {
  const context = React.useContext(DialogContext);
  if (!context || !context.open) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4" onClick={() => context.setOpen(false)}>
      <div className="w-full max-w-md rounded-sm bg-card text-card-foreground p-6 shadow-lg" onClick={(event) => event.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

export function DialogHeader({ children }: DialogProps) {
  return <div className="mb-4 space-y-1">{children}</div>;
}

export function DialogTitle({ children }: DialogProps) {
  return <h2 className="text-lg font-semibold">{children}</h2>;
}

export function DialogDescription({ children }: DialogProps) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

export function DialogFooter({ children, className }: DialogProps & { className?: string }) {
  return <div className={`mt-4 flex justify-end gap-2 ${className ?? ''}`}>{children}</div>;
}

export function DialogClose({ children, className }: { children: React.ReactNode; className?: string }) {
  const context = React.useContext(DialogContext);
  if (!context) throw new Error('DialogClose must be used within Dialog');

  return (
    <button onClick={() => context.setOpen(false)} className={className}>
      {children}
    </button>
  );
}
