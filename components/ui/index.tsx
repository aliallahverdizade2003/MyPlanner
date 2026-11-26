import type {
  ReactNode,
  HTMLAttributes,
  ButtonHTMLAttributes,
  ElementType,
} from "react";
import {Slot} from "@radix-ui/react-slot";
import {cva} from "class-variance-authority";
const buttonVariants=cva("button",{variants:{variant:{default:"btn-default",secondary:"btn-secondary",outline:"btn-outline",ghost:"btn-ghost",danger:"btn-danger"},size:{sm:"btn-sm",md:"btn-md",icon:"btn-icon"}},defaultVariants:{variant:"default",size:"md"}});
export function cn(...classes: (string | false | undefined | null)[]) {
  return classes.filter(Boolean).join(" ");
}
export function Button({
  asChild = false,
  variant = "default",
  size = "md",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean;
  variant?: "default" | "secondary" | "outline" | "ghost" | "danger";
  size?: "md" | "sm" | "icon";
}) {
  const Component=asChild?Slot:"button";
  return (
    <Component
      className={buttonVariants({variant,size,className})}
      {...props}
    />
  );
}
export function Panel({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={cn("panel", className)} {...props} />;
}
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <small>{eyebrow}</small>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </header>
  );
}
export function EmptyState({
  title,
  description,
  action,
  icon: Icon,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ElementType;
}) {
  return (
    <div className="empty">
      {Icon && <Icon size={26} />}
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
export function Field({
  label,
  children,
  hint,
  className,
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("field", className)}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "amber" | "red";
  className?: string;
}) {
  return (
    <span className={cn("badge", "badge-" + tone, className)}>{children}</span>
  );
}
