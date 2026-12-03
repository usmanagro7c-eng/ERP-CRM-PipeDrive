import { useEffect, useState } from "react";
import { Loader2, Paperclip, UserPlus, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import * as api from "@/lib/api";

interface SalesOrderAssignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderName: string;
}

export function SalesOrderAssignDialog({
  open,
  onOpenChange,
  orderName,
}: SalesOrderAssignDialogProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState<api.AssignmentUserOption[]>([]);
  const [groups, setGroups] = useState<api.AssignmentUserGroupOption[]>([]);
  const [selectedGroup, setSelectedGroup] = useState("");
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<"Low" | "Medium" | "High">("Medium");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);

  useEffect(() => {
    if (!open || !orderName) return;
    let cancelled = false;
    setLoading(true);
    setSelectedGroup("");
    setGroupMembers([]);
    setSelectedAssignees([]);
    setDueDate("");
    setPriority("Medium");
    setDescription("");
    setFiles([]);

    api
      .getSalesOrderAssignmentOptions()
      .then((res) => {
        if (cancelled) return;
        setUsers(res.users);
        setGroups(res.userGroups);
      })
      .catch(() => {
        if (!cancelled) toast.error("Could not load assignment options");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, orderName]);

  async function handleGroupChange(groupName: string) {
    setSelectedGroup(groupName);
    if (!groupName || groupName === "__none__") {
      setSelectedAssignees((curr) => curr.filter((u) => !groupMembers.includes(u)));
      setGroupMembers([]);
      return;
    }
    try {
      const members = await api.getUserGroupMembers(groupName);
      setSelectedAssignees((curr) => [
        ...new Set([...curr.filter((u) => !groupMembers.includes(u)), ...members]),
      ]);
      setGroupMembers(members);
    } catch {
      toast.error("Could not load user group members");
    }
  }

  function toggleAssignee(userName: string) {
    setSelectedAssignees((curr) =>
      curr.includes(userName) ? curr.filter((u) => u !== userName) : [...curr, userName],
    );
  }

  async function handleSubmit() {
    if (selectedAssignees.length === 0) {
      toast.error("Select at least one assignee");
      return;
    }
    setSaving(true);
    try {
      for (const file of files) {
        await api.uploadAttachment({
          file,
          doctype: api.SALES_ORDER_DOCTYPE,
          docname: orderName,
        });
      }
      const res = await api.assignSalesOrder(orderName, {
        assignTo: selectedAssignees,
        date: dueDate,
        priority,
        description: description.trim(),
      });
      const rawMsgs = res["_server_messages"];
      if (typeof rawMsgs === "string" && rawMsgs.includes("Already in the following Users ToDo list")) {
        toast.error("One or more selected users are already assigned to this Sales Order");
        return;
      }

      if (files.length > 0) {
        try {
          const [orderFiles, sender] = await Promise.all([
            api.getSalesOrderAttachments(orderName),
            api.getDefaultOutgoingEmailSender(),
          ]);
          const recipients = selectedAssignees
            .map((userName) => {
              const u = users.find((usr) => usr.name === userName);
              const email = u?.email?.trim() || (userName.includes("@") ? userName.trim() : "");
              return email;
            })
            .filter(Boolean);
          const attachmentNames = orderFiles.map((f) => f.name).filter(Boolean);
          if (recipients.length > 0 && attachmentNames.length > 0) {
            await api.emailSalesOrderAssignment({
              name: orderName,
              sender,
              recipients,
              attachmentNames,
              description: description.trim(),
            });
            toast.success(`Sales Order ${orderName} assigned & attachment email queued`);
            onOpenChange(false);
            return;
          }
        } catch (emailErr) {
          toast.warning(
            `Assigned, but attachment email could not be sent: ${
              emailErr instanceof Error ? emailErr.message : "Email not configured"
            }`,
          );
          onOpenChange(false);
          return;
        }
      }

      toast.success(`Sales Order ${orderName} assigned`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not assign Sales Order");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] sm:max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <UserPlus className="size-4 text-primary" />
            Assign Sales Order {orderName}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Assign this Sales Order to team members or a user group, optionally attaching files.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8 gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading users and groups...
          </div>
        ) : (
          <div className="space-y-3 py-1">
            {groups.length > 0 && (
              <div className="space-y-1">
                <Label className="text-xs">User Group (Optional)</Label>
                <Select value={selectedGroup || "__none__"} onValueChange={handleGroupChange}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select user group..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" className="text-xs">
                      — None —
                    </SelectItem>
                    {groups.map((g) => (
                      <SelectItem key={g.name} value={g.name} className="text-xs">
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">
                Assign To <span className="text-destructive">*</span>
              </Label>
              <div className="max-h-36 overflow-y-auto rounded-md border border-border/70 p-2 space-y-1 bg-muted/20">
                {users.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2 text-center">No users found</p>
                ) : (
                  users.map((u) => {
                    const checked = selectedAssignees.includes(u.name);
                    return (
                      <label
                        key={u.name}
                        className="flex items-center gap-2 text-xs py-1 px-1.5 rounded hover:bg-muted/50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAssignee(u.name)}
                          className="rounded border-border"
                        />
                        <span className="font-medium text-foreground truncate">
                          {u.full_name || u.name}
                        </span>
                        {u.email && (
                          <span className="text-[11px] text-muted-foreground truncate ml-auto">
                            {u.email}
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Complete By</Label>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Priority</Label>
                <Select
                  value={priority}
                  onValueChange={(v) => setPriority(v as "Low" | "Medium" | "High")}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Low" className="text-xs">
                      Low
                    </SelectItem>
                    <SelectItem value="Medium" className="text-xs">
                      Medium
                    </SelectItem>
                    <SelectItem value="High" className="text-xs">
                      High
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Comment / Instructions</Label>
              <Textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add assignment instructions..."
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs flex items-center gap-1.5">
                <Paperclip className="size-3.5" />
                Attach Files (Optional)
              </Label>
              <Input
                type="file"
                multiple
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                className="h-8 text-xs cursor-pointer"
              />
              {files.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {files.map((f, idx) => (
                    <span
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1 text-[11px] bg-muted px-2 py-0.5 rounded"
                    >
                      {f.name}
                      <button
                        type="button"
                        onClick={() => setFiles((curr) => curr.filter((_, i) => i !== idx))}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSubmit()}
            disabled={loading || saving || selectedAssignees.length === 0}
          >
            {saving && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
            Assign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
