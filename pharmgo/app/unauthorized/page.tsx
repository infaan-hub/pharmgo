"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { AlertIcon } from "@/components/ui/icons";
import { defaultHomeForRole } from "@/lib/auth/roles";

export default function UnauthorizedPage() {
  const { user } = useAuth();
  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center px-4 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-danger/15 text-danger">
        <AlertIcon size={30} />
      </span>
      <h1 className="mt-5 font-display text-3xl font-bold text-foreground">
        Access denied
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Your role cannot open this area of PharmGo. If you believe this is a
        mistake, ask an administrator to check your account assignment.
      </p>
      <div className="mt-6 flex gap-2">
        <Link href={user ? defaultHomeForRole(user.role) : "/"}>
          <Button>Go to my workspace</Button>
        </Link>
        <Link href="/stores">
          <Button variant="secondary">Pharmacy picker</Button>
        </Link>
      </div>
    </div>
  );
}
