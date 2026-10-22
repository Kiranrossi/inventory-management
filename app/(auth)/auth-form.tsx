"use client";

import { CircleAlert, MailCheck } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type AuthFormState, signIn, signUp } from "./actions";

type Mode = "sign-in" | "sign-up";

const COPY: Record<Mode, { title: string; description: string; submit: string; pending: string }> = {
  "sign-in": {
    title: "Sign in",
    description: "Use the email and password you registered with.",
    submit: "Sign in",
    pending: "Signing in…",
  },
  "sign-up": {
    title: "Create your account",
    description: "The owner approves new accounts before they can see stock.",
    submit: "Create account",
    pending: "Creating account…",
  },
};

export function AuthForm({ mode, next }: { mode: Mode; next?: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(mode === "sign-in" ? signIn : signUp, undefined);
  const copy = COPY[mode];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <form action={action}>
        <CardContent className="flex flex-col gap-4">
          {state?.error && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertDescription>{state.error}</AlertDescription>
            </Alert>
          )}
          {state?.notice && (
            <Alert>
              <MailCheck aria-hidden />
              <AlertDescription>{state.notice}</AlertDescription>
            </Alert>
          )}

          {mode === "sign-up" && (
            <div className="grid gap-1.5">
              <Label htmlFor="fullName">Your name</Label>
              <Input id="fullName" name="fullName" autoComplete="name" required />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={state?.email}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
              minLength={mode === "sign-up" ? 8 : undefined}
              required
            />
            {mode === "sign-up" && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
          </div>
          {next && <input type="hidden" name="next" value={next} />}
        </CardContent>
        <CardFooter className="mt-6 flex flex-col gap-3">
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? copy.pending : copy.submit}
          </Button>
          <p className="text-sm text-muted-foreground">
            {mode === "sign-in" ? (
              <>
                New to the team?{" "}
                <Link href="/signup" className="font-medium text-primary hover:underline">
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link href="/login" className="font-medium text-primary hover:underline">
                  Sign in
                </Link>
              </>
            )}
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}
