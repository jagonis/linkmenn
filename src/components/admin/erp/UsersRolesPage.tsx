import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { ShieldCheck, Trash2 } from "lucide-react";

interface UserRow { user_id: string; full_name: string | null; phone: string | null; roles: string[]; }
const ROLE_OPTIONS = ["admin", "manager", "cashier", "moderator", "user"] as const;

const UsersRolesPage = () => {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [{ data: profiles }, { data: roles }] = await Promise.all([
      supabase.from("profiles").select("user_id, full_name, phone"),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    const map = new Map<string, UserRow>();
    (profiles || []).forEach((p: any) => map.set(p.user_id, { user_id: p.user_id, full_name: p.full_name, phone: p.phone, roles: [] }));
    (roles || []).forEach((r: any) => {
      const u = map.get(r.user_id) || { user_id: r.user_id, full_name: null, phone: null, roles: [] };
      u.roles.push(r.role);
      map.set(r.user_id, u);
    });
    setRows(Array.from(map.values()));
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const grant = async (userId: string, role: string) => {
    const { error } = await supabase.from("user_roles").insert([{ user_id: userId, role: role as any }]);
    if (error) return toast.error(error.message);
    toast.success(`Granted ${role}`);
    load();
  };
  const revoke = async (userId: string, role: string) => {
    const { error } = await supabase.from("user_roles").delete().eq("user_id", userId).eq("role", role as any);
    if (error) return toast.error(error.message);
    toast.success(`Revoked ${role}`);
    load();
  };

  return (
    <Card><CardContent className="pt-6">
      <div className="flex items-center gap-2 mb-3"><ShieldCheck className="h-4 w-4 text-primary" /><h3 className="font-semibold">Users & Roles</h3></div>
      <p className="text-xs text-muted-foreground mb-4">Roles control what each staff member can access. Admins manage everything; cashiers run POS; managers handle stock & GRNs.</p>
      <Table>
        <TableHeader><TableRow><TableHead>User</TableHead><TableHead>Phone</TableHead><TableHead>Current Roles</TableHead><TableHead className="w-64">Add Role</TableHead></TableRow></TableHeader>
        <TableBody>
          {loading ? <TableRow><TableCell colSpan={4} className="text-center py-12 text-muted-foreground">Loading…</TableCell></TableRow>
            : rows.length === 0 ? <TableRow><TableCell colSpan={4} className="text-center py-12 text-muted-foreground">No users registered yet.</TableCell></TableRow>
              : rows.map(u => (
                <TableRow key={u.user_id}>
                  <TableCell className="font-medium">{u.full_name || <span className="text-muted-foreground italic">unnamed</span>}<div className="text-xs text-muted-foreground font-mono">{u.user_id.slice(0, 8)}…</div></TableCell>
                  <TableCell className="text-xs">{u.phone || "—"}</TableCell>
                  <TableCell>
                    <div className="flex gap-1 flex-wrap">
                      {u.roles.length === 0 ? <span className="text-xs text-muted-foreground italic">no roles</span> :
                        u.roles.map(r => (
                          <Badge key={r} variant="secondary" className="gap-1">
                            {r}<button onClick={() => revoke(u.user_id, r)} className="hover:text-destructive"><Trash2 className="h-3 w-3" /></button>
                          </Badge>
                        ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Select onValueChange={(v) => grant(u.user_id, v)}>
                      <SelectTrigger><SelectValue placeholder="Grant role…" /></SelectTrigger>
                      <SelectContent>{ROLE_OPTIONS.filter(r => !u.roles.includes(r)).map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))}
        </TableBody>
      </Table>
    </CardContent></Card>
  );
};

export default UsersRolesPage;
