"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * ⚠️ ĐỪNG THÊM "tiêu đề dính" (sticky header) theo cách gỡ `overflow-x` — đã thử và gỡ bỏ
 * ngày 03/09/2026 sau khi đo thật trong Chrome:
 *  1. `position: sticky` trên `<th>` KHÔNG bám (cả border-collapse collapse lẫn separate);
 *     chỉ đặt trên `<thead>` mới bám.
 *  2. Nhưng `overflow-x: auto` ở wrapper khiến trình duyệt tự tính `overflow-y: auto` →
 *     wrapper thành vùng cuộn riêng, sticky bám vào nó nên vô dụng.
 *  3. Gỡ `overflow-x` để cứu (1)+(2) thì bảng RỘNG HƠN KHUNG bị CẮT CỤT: bảng /leads rộng
 *     1358px trong khung 1136px, hai cột cuối văng ra 1525px/1623px, không cuộn tới được.
 * ⇒ Muốn sticky thật thì phải cho bảng một khung CUỘN DỌC riêng (max-height + overflow-y),
 *   tức đổi hành vi cuộn của người dùng — cân nhắc riêng, đừng làm lén trong component này.
 */
function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto rounded-lg border border-border bg-card shadow-tactile"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "bg-muted/45 text-muted-foreground h-8 px-2 text-left align-middle text-[10px] font-bold tracking-[0.03em] whitespace-nowrap uppercase [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "px-2 py-1.5 align-middle whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
