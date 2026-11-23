"use client";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function InactiveAccount() {
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="max-w-sm">
        <CardContent className="space-y-4 pt-6 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="text-lg font-semibold">Account not active</h1>
          <p className="text-sm text-muted-foreground">Your account is disabled or has not been activated yet. Ask the club owner to enable access.</p>
          <Button onClick={logout} variant="outline" className="w-full">Sign out</Button>
        </CardContent>
      </Card>
    </div>
  );
}
