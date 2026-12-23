"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Archive, ArrowDown, ArrowUp, MoreHorizontal, Pencil, Plus, RotateCcw, Star } from "lucide-react";
import { stageColors, stageKinds, type Pipeline, type Stage, type StageColor, type StageKind } from "@/lib/crm-deals";
import { cn } from "@/lib/utils";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PhoneSheet, PhoneSheetClose, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { PhoneStageList } from "./phone-stage-list";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCrmRequest } from "../request";
import { StageDot } from "./stage-badge";

type Editing = { kind: "pipeline-new" } | { kind: "pipeline-rename"; pipeline: Pipeline } | { kind: "stage-new"; pipeline: Pipeline } | { kind: "stage-edit"; stage: Stage };

/** Pipelines and their ordered stages. Owners and admins edit; everyone else reads. */
export function PipelineSettings({ tenantId, pipelines, writable }: { tenantId: string; pipelines: Pipeline[]; writable: boolean }) {
  const t = useTranslations("Deals");
  const router = useRouter();
  const crmRequest = useCrmRequest();
  const [editing, setEditing] = useState<Editing | null>(null), [busy, setBusy] = useState(""), [error, setError] = useState("");
  useCreateIntent("pipeline", () => setEditing({ kind: "pipeline-new" }), writable);
  const api = `/api/workspaces/${tenantId}/crm`;
  /** `keepalive`: the save finishes even when the page is closed or reloaded right after (a dropped stage). */
  async function run(key: string, path: string, method: "PATCH" | "PUT" | "POST", body: unknown, keepalive = false) {
    setBusy(key); setError("");
    const result = await crmRequest(`${api}${path}`, { method, body, keepalive });
    setBusy("");
    if (!result.ok) { setError(result.error); return result.error; }
    router.refresh();
    return null;
  }
  function moveStage(pipeline: Pipeline, index: number, delta: number) {
    const live = pipeline.stages.filter((stage) => !stage.archivedAt).map((stage) => stage.id);
    const [item] = live.splice(index, 1); live.splice(index + delta, 0, item);
    void run(`order-${pipeline.id}`, `/pipelines/${pipeline.id}/stages`, "PUT", { stageIds: live });
  }
  const kindLabel = (kind: StageKind) => t(`stageKinds.${kind}`);
  return <div className="space-y-4">
    {/* A phone: New pipeline is under the header's menu. */}
    {writable && <ShellHeaderPortal><div className="ms-auto lg:hidden" data-pipeline-phone-actions="">
      <DropdownMenu modal={false}><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")}><MoreHorizontal aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" onSelect={() => setEditing({ kind: "pipeline-new" })}><Plus aria-hidden="true" />{t("newPipeline")}</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>
    </div></ShellHeaderPortal>}
    {writable && <div className="flex justify-end max-lg:hidden"><Button size="responsive" className="lg:h-8 lg:px-3" onClick={() => setEditing({ kind: "pipeline-new" })}><Plus aria-hidden="true" />{t("newPipeline")}</Button></div>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {pipelines.map((pipeline) => {
      const live = pipeline.stages.filter((stage) => !stage.archivedAt), archived = pipeline.stages.filter((stage) => stage.archivedAt);
      const editable = writable && !pipeline.archivedAt;
      return <Card key={pipeline.id} className={cn("gap-3", pipeline.archivedAt && "opacity-80")}>
        <CardHeader className="max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:items-center"><CardTitle className="flex min-w-0 flex-wrap items-center gap-2 text-base"><span className="min-w-0 break-words lg:truncate">{pipeline.name}</span>
          {pipeline.isDefault && <Badge variant="secondary" className="font-normal">{t("default")}</Badge>}
          {pipeline.archivedAt && <Badge variant="secondary" className="font-normal text-muted-foreground">{t("archived")}</Badge>}</CardTitle>
          {writable && <CardAction className="flex items-center gap-2 max-lg:self-center">
            {editable && <Button size="responsive" variant="outline" className="max-lg:hidden lg:h-8 lg:px-3" onClick={() => setEditing({ kind: "stage-new", pipeline })} disabled={live.length >= 20}><Plus aria-hidden="true" />{t("addStage")}</Button>}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild><Button size="icon-responsive" variant="ghost" className="lg:size-8" aria-label={t("pipelineActions", { pipeline: pipeline.name })} disabled={!!busy}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {editable && <DropdownMenuItem onSelect={() => setEditing({ kind: "pipeline-rename", pipeline })}><Pencil aria-hidden="true" />{t("renamePipeline")}</DropdownMenuItem>}
                {editable && !pipeline.isDefault && <DropdownMenuItem onSelect={() => void run(pipeline.id, `/pipelines/${pipeline.id}`, "PATCH", { isDefault: true, version: pipeline.version })}><Star aria-hidden="true" />{t("makeDefault")}</DropdownMenuItem>}
                {pipeline.archivedAt ? <DropdownMenuItem onSelect={() => void run(pipeline.id, `/pipelines/${pipeline.id}`, "PATCH", { archived: false, version: pipeline.version })}><RotateCcw aria-hidden="true" />{t("restorePipeline")}</DropdownMenuItem>
                  : !pipeline.isDefault && <DropdownMenuItem onSelect={() => void run(pipeline.id, `/pipelines/${pipeline.id}`, "PATCH", { archived: true, version: pipeline.version })}><Archive aria-hidden="true" />{t("archivePipeline")}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </CardAction>}
        </CardHeader>
        {/* A phone: each stage is a row with its whole name, dragged by its handle; "Add stage" is the last row. */}
        <CardContent className="px-0 lg:hidden">
          <PhoneStageList pipeline={pipeline} editable={editable} busy={!!busy} kindLabel={kindLabel}
            onReorder={(stageIds) => run(`order-${pipeline.id}`, `/pipelines/${pipeline.id}/stages`, "PUT", { stageIds }, true)}
            onRename={(stage) => setEditing({ kind: "stage-edit", stage })}
            onArchive={(stage, archived) => void run(stage.id, `/stages/${stage.id}`, "PATCH", { archived, version: stage.version })}
            onAdd={() => setEditing({ kind: "stage-new", pipeline })} />
        </CardContent>
        <CardContent className="px-0 max-lg:hidden">
          <div className="@container"><Table aria-label={t("stagesOf", { pipeline: pipeline.name })} className="table-fixed">
            <TableHeader><TableRow>
              {editable && <TableHead className="w-28 pl-6 lg:w-20"><span className="sr-only">{t("order")}</span></TableHead>}
              <TableHead className={cn(!editable && "pl-6")}>{t("stage")}</TableHead>
              <TableHead className="w-24">{t("stageKind")}</TableHead>
              {editable && <TableHead className="w-16 pr-6 lg:w-14"><span className="sr-only">{t("actions")}</span></TableHead>}
            </TableRow></TableHeader>
            <TableBody>{[...live, ...archived].map((stage) => { const index = live.indexOf(stage), isArchived = !!stage.archivedAt;
              return <TableRow key={stage.id} className={cn("h-11", isArchived && "text-muted-foreground")}>
                {editable && <TableCell className="pl-6">{!isArchived && <span className="flex gap-0.5">
                  <Button size="icon-responsive" variant="ghost" className="lg:size-6" disabled={index === 0 || !!busy} aria-label={t("moveStageUp", { stage: stage.name })} onClick={() => moveStage(pipeline, index, -1)}><ArrowUp aria-hidden="true" /></Button>
                  <Button size="icon-responsive" variant="ghost" className="lg:size-6" disabled={index === live.length - 1 || !!busy} aria-label={t("moveStageDown", { stage: stage.name })} onClick={() => moveStage(pipeline, index, 1)}><ArrowDown aria-hidden="true" /></Button>
                </span>}</TableCell>}
                <TableCell className={cn("overflow-hidden", !editable && "pl-6")}><span className="flex min-w-0 items-center gap-2"><StageDot color={stage.color} /><span className="truncate font-medium">{stage.name}</span>{isArchived && <Badge variant="secondary" className="h-5 shrink-0 text-xs font-normal">{t("removedStage")}</Badge>}</span></TableCell>
                <TableCell className="text-xs">{kindLabel(stage.kind)}</TableCell>
                {editable && <TableCell className="pr-6 text-right"><DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild><Button size="icon-responsive" variant="ghost" className="lg:size-8" disabled={!!busy} aria-label={t("stageActions", { stage: stage.name })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {!isArchived && <DropdownMenuItem onSelect={() => setEditing({ kind: "stage-edit", stage })}><Pencil aria-hidden="true" />{t("editStage")}</DropdownMenuItem>}
                    {isArchived ? <DropdownMenuItem onSelect={() => void run(stage.id, `/stages/${stage.id}`, "PATCH", { archived: false, version: stage.version })}><RotateCcw aria-hidden="true" />{t("restoreStage")}</DropdownMenuItem>
                      : <DropdownMenuItem onSelect={() => void run(stage.id, `/stages/${stage.id}`, "PATCH", { archived: true, version: stage.version })}><Archive aria-hidden="true" />{t("archiveStage")}</DropdownMenuItem>}
                  </DropdownMenuContent>
                </DropdownMenu></TableCell>}
              </TableRow>; })}</TableBody>
          </Table></div>
        </CardContent>
      </Card>;
    })}
    <p className="text-xs leading-relaxed text-muted-foreground max-lg:hidden">{t("pipelineSettingsHelp")}</p>
    {editing && <SettingsDialog key={JSON.stringify(editing).slice(0, 80)} editing={editing} kindLabel={kindLabel} onClose={() => setEditing(null)}
      onSubmit={async (values) => {
        if (editing.kind === "pipeline-new") return run("new", "/pipelines", "POST", { name: values.name });
        if (editing.kind === "pipeline-rename") return run(editing.pipeline.id, `/pipelines/${editing.pipeline.id}`, "PATCH", { name: values.name, version: editing.pipeline.version });
        if (editing.kind === "stage-new") return run("stage", `/pipelines/${editing.pipeline.id}/stages`, "POST", { name: values.name, kind: values.kind, color: values.color });
        return run(editing.stage.id, `/stages/${editing.stage.id}`, "PATCH", { name: values.name, color: values.color, version: editing.stage.version });
      }} />}
  </div>;
}

type Values = { name: string; kind: StageKind; color: StageColor };
function SettingsDialog({ editing, kindLabel, onClose, onSubmit }: { editing: Editing; kindLabel: (kind: StageKind) => string; onClose: () => void; onSubmit: (values: Values) => Promise<string | null> }) {
  const t = useTranslations("Deals");
  const stage = editing.kind === "stage-edit" ? editing.stage : null, isStage = editing.kind === "stage-new" || editing.kind === "stage-edit";
  const [values, setValues] = useState<Values>({
    name: editing.kind === "pipeline-rename" ? editing.pipeline.name : stage?.name ?? "", kind: stage?.kind ?? "open",
    color: stage?.color ?? "neutral",
  });
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const title = { "pipeline-new": t("newPipeline"), "pipeline-rename": t("renamePipeline"), "stage-new": t("addStage"), "stage-edit": t("editStage") }[editing.kind];
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); setProblem("");
    setBusy(true);
    const failure = await onSubmit({ ...values, name: values.name.trim() });
    setBusy(false);
    if (failure) setProblem(failure); else onClose();
  }
  return <PhoneSheet open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <PhoneSheetContent fit title={title} closeLabel={t("cancel")} className="overflow-y-auto">
      <p className="mb-4 text-center text-xs text-muted-foreground">{isStage ? t("stageDialogHelp") : t("pipelineDialogHelp")}</p>
      <form onSubmit={submit} className="space-y-4">
        {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
        <Field className="gap-2"><FieldLabel htmlFor="settings-name">{isStage ? t("stageName") : t("pipelineName")}</FieldLabel>
          <Input id="settings-name" className="max-lg:h-11 max-lg:text-base" required maxLength={60} value={values.name} autoFocus onChange={(event) => setValues({ ...values, name: event.target.value })} /></Field>
        {isStage && <>
          <div>
            <Field className="gap-2"><FieldLabel htmlFor="settings-kind">{t("stageKind")}</FieldLabel>
              <NativeSelect id="settings-kind" value={values.kind} disabled={!!stage} onChange={(event) => setValues({ ...values, kind: event.target.value as StageKind })} className="w-full max-lg:h-11 max-lg:py-0 max-lg:text-base">
                {stageKinds.map((kind) => <NativeSelectOption key={kind} value={kind}>{kindLabel(kind)}</NativeSelectOption>)}
              </NativeSelect></Field>
          </div>
          {stage && <FieldDescription className="-mt-2 text-xs">{t("stageKindFixed")}</FieldDescription>}
          <fieldset><legend id="settings-color" className="mb-2 text-sm font-medium">{t("stageColor")}</legend>
            <RadioGroup aria-labelledby="settings-color" value={values.color} onValueChange={(color) => setValues({ ...values, color: color as StageColor })} className="flex flex-wrap gap-3">
              {stageColors.map((color) => <Label key={color} className="flex items-center gap-1.5 text-xs font-normal"><RadioGroupItem value={color} /><StageDot color={color} />{t(`stageColors.${color}`)}</Label>)}
            </RadioGroup></fieldset>
        </>}
        <div className="flex flex-col gap-2 lg:flex-row lg:justify-end"><PhoneSheetClose asChild><Button type="button" variant="ghost" className="max-lg:hidden" disabled={busy}>{t("cancel")}</Button></PhoneSheetClose><Button className="max-lg:min-h-11" disabled={busy}>{busy ? t("saving") : t("save")}</Button></div>
      </form>
    </PhoneSheetContent>
  </PhoneSheet>;
}
