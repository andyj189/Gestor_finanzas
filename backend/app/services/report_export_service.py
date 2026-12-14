from decimal import Decimal
from html import escape
from io import BytesIO
from typing import Any, Sequence

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Table,
    TableStyle,
)

from app.models.goal import Goal


def _money(value: object) -> Decimal:
    return Decimal(str(value or 0))


def _format_money(value: object) -> str:
    return f"S/ {_money(value):,.2f}"


def _append_text_row(worksheet: Any, values: list[str]) -> None:
    worksheet.append(values)
    for cell in worksheet[worksheet.max_row]:
        cell.data_type = "s"


def build_excel_report(summary: dict[str, Any], goals: Sequence[Goal]) -> bytes:
    workbook = Workbook()
    overview = workbook.active
    overview.title = "Resumen"
    overview.merge_cells("A1:B1")
    overview["A1"] = "FinanceFlow - Reporte financiero"
    overview["A1"].font = Font(bold=True, color="FFFFFF", size=16)
    overview["A1"].fill = PatternFill("solid", fgColor="172554")
    overview["A1"].alignment = Alignment(vertical="center")
    overview.row_dimensions[1].height = 30
    overview.append(["Periodo", f"{summary['period']['from']} al {summary['period']['to']}"])
    overview.append([])
    overview.append(["Indicador", "Importe"])
    overview_rows = [
        ("Ingresos", summary["totals"]["income"]),
        ("Gastos", summary["totals"]["expense"]),
        ("Ahorro del periodo", summary["allocation"]["savings"]),
        ("Saldo del periodo", summary["totals"]["balance"]),
    ]
    for label, amount in overview_rows:
        overview.append([label, _money(amount)])
    for cell in overview[4]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="0F766E")
    for row in range(5, 9):
        overview.cell(row=row, column=2).number_format = '"S/ "#,##0.00;[Red]-"S/ "#,##0.00'
    overview.column_dimensions["A"].width = 28
    overview.column_dimensions["B"].width = 26

    expenses = workbook.create_sheet("Gastos por categoría")
    expenses.append(["Categoría", "Importe"])
    for item in summary["expenses_by_category"]:
        _append_text_row(expenses, [item["name"]])
        expenses.cell(row=expenses.max_row, column=2, value=_money(item["total"]))
    _format_sheet_header(expenses)
    expenses.column_dimensions["A"].width = 32
    expenses.column_dimensions["B"].width = 20
    _format_money_column(expenses, 2)

    evolution = workbook.create_sheet("Evolución")
    evolution.append(["Periodo", "Ingresos", "Gastos", "Balance"])
    for item in summary["evolution"]:
        evolution.append([
            item["period"],
            _money(item["ingreso"]),
            _money(item["gasto"]),
            _money(item["balance"]),
        ])
    _format_sheet_header(evolution)
    for column, width in zip(("A", "B", "C", "D"), (18, 20, 20, 20)):
        evolution.column_dimensions[column].width = width
    for column in range(2, 5):
        _format_money_column(evolution, column)

    goals_sheet = workbook.create_sheet("Metas de ahorro")
    goals_sheet.append([
        "Meta",
        "Descripción",
        "Ahorrado",
        "Objetivo",
        "Progreso",
        "Estado",
        "Fecha límite",
    ])
    for goal in goals:
        progress = (
            float(min(goal.current_amount / goal.target_amount, Decimal("1")))
            if goal.target_amount > 0
            else 0
        )
        _append_text_row(goals_sheet, [goal.name, goal.description])
        row = goals_sheet.max_row
        goals_sheet.cell(row=row, column=3, value=goal.current_amount)
        goals_sheet.cell(row=row, column=4, value=goal.target_amount)
        goals_sheet.cell(row=row, column=5, value=progress)
        goals_sheet.cell(row=row, column=6, value=goal.status)
        goals_sheet.cell(row=row, column=7, value=goal.deadline)
    _format_sheet_header(goals_sheet)
    for column, width in zip("ABCDEFG", (28, 36, 18, 18, 14, 16, 18)):
        goals_sheet.column_dimensions[column].width = width
    for row in range(2, goals_sheet.max_row + 1):
        goals_sheet.cell(row=row, column=3).number_format = '"S/ "#,##0.00'
        goals_sheet.cell(row=row, column=4).number_format = '"S/ "#,##0.00'
        goals_sheet.cell(row=row, column=5).number_format = "0.0%"

    for worksheet in workbook.worksheets:
        worksheet.freeze_panes = "A2" if worksheet is not overview else "A4"
        worksheet.auto_filter.ref = worksheet.dimensions
    overview.auto_filter.ref = f"A4:B{overview.max_row}"

    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


def _format_sheet_header(worksheet: Any) -> None:
    for cell in worksheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="0F766E")
        cell.alignment = Alignment(vertical="center")
    worksheet.freeze_panes = "A2"


def _format_money_column(worksheet: Any, column: int) -> None:
    for row in range(2, worksheet.max_row + 1):
        worksheet.cell(row=row, column=column).number_format = '"S/ "#,##0.00;[Red]-"S/ "#,##0.00'


def build_pdf_report(summary: dict[str, Any], goals: Sequence[Goal]) -> bytes:
    output = BytesIO()
    document = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=16 * mm,
        leftMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title="FinanceFlow - Reporte financiero",
        author="FinanceFlow",
    )
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name="ReportTitle",
        parent=styles["Title"],
        textColor=colors.HexColor("#172554"),
        alignment=TA_CENTER,
        spaceAfter=5,
    ))
    styles.add(ParagraphStyle(
        name="ReportPeriod",
        parent=styles["Normal"],
        textColor=colors.HexColor("#475569"),
        alignment=TA_CENTER,
        spaceAfter=16,
    ))
    styles.add(ParagraphStyle(
        name="ReportSection",
        parent=styles["Heading2"],
        textColor=colors.HexColor("#0F766E"),
        spaceBefore=12,
        spaceAfter=7,
    ))
    styles.add(ParagraphStyle(
        name="SmallCell",
        parent=styles["BodyText"],
        fontSize=8,
        leading=10,
    ))

    content: list[Any] = [
        Paragraph("FinanceFlow - Reporte financiero", styles["ReportTitle"]),
        Paragraph(
            f"Periodo: {escape(summary['period']['from'])} al {escape(summary['period']['to'])}",
            styles["ReportPeriod"],
        ),
    ]
    metrics = [
        ["Ingresos", "Gastos", "Ahorro", "Saldo"],
        [
            _format_money(summary["totals"]["income"]),
            _format_money(summary["totals"]["expense"]),
            _format_money(summary["allocation"]["savings"]),
            _format_money(summary["totals"]["balance"]),
        ],
    ]
    content.extend([
        _pdf_table(metrics, [colors.HexColor("#172554"), colors.HexColor("#E2E8F0")]),
        Paragraph("Gastos por categoría", styles["ReportSection"]),
    ])
    category_rows = [["Categoría", "Importe"]]
    category_rows.extend([
        [Paragraph(escape(item["name"]), styles["SmallCell"]), _format_money(item["total"])]
        for item in summary["expenses_by_category"]
    ])
    if len(category_rows) == 1:
        category_rows.append(["Sin gastos en este periodo", "-"])
    content.append(_pdf_table(category_rows))

    content.append(Paragraph("Evolución", styles["ReportSection"]))
    evolution_rows = [["Periodo", "Ingresos", "Gastos", "Balance"]]
    evolution_rows.extend([
        [
            item["period"],
            _format_money(item["ingreso"]),
            _format_money(item["gasto"]),
            _format_money(item["balance"]),
        ]
        for item in summary["evolution"]
    ])
    if len(evolution_rows) == 1:
        evolution_rows.append(["Sin movimientos en este periodo", "-", "-", "-"])
    content.append(_pdf_table(evolution_rows))

    content.append(Paragraph("Metas de ahorro", styles["ReportSection"]))
    goal_rows = [["Meta", "Ahorrado", "Objetivo", "Progreso", "Estado"]]
    goal_rows.extend([
        [
            Paragraph(escape(goal.name), styles["SmallCell"]),
            _format_money(goal.current_amount),
            _format_money(goal.target_amount),
            f"{min(goal.current_amount / goal.target_amount * 100, Decimal('100')):.1f}%",
            goal.status.capitalize(),
        ]
        for goal in goals
    ])
    if len(goal_rows) == 1:
        goal_rows.append(["Sin metas de ahorro", "-", "-", "-", "-"])
    content.append(_pdf_table(goal_rows))
    document.build(content)
    return output.getvalue()


def _pdf_table(rows: list[list[Any]], metric_colors: list[Any] | None = None) -> Table:
    table = Table(rows, repeatRows=1, hAlign="LEFT")
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F766E")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5E1")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]
    if metric_colors:
        style.extend([
            ("BACKGROUND", (0, 0), (-1, 0), metric_colors[0]),
            ("BACKGROUND", (0, 1), (-1, 1), metric_colors[1]),
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
        ])
    table.setStyle(TableStyle(style))
    return table
