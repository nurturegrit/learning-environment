import json
import re
import html
import textwrap
import pygments
from pygments.lexers import CppLexer
from pygments.token import (
    Token, Keyword, Name, Comment, String, Number, Operator, Punctuation
)

from reportlab.lib.pagesizes import letter
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, PageBreak, Table, TableStyle, XPreformatted
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT, TA_JUSTIFY
from reportlab.lib import colors
from reportlab.pdfgen import canvas

PAGE_W, PAGE_H = letter # 612 x 792 pt
MARGIN = 24
USABLE_W = PAGE_W - 2 * MARGIN # 564 pt
USABLE_H = PAGE_H - 2 * MARGIN # 744 pt

# LeetCode / VS Code Dark Plus Palette
BG_DARK = colors.HexColor("#0B0F19")      # Deep canvas dark
CARD_BG = colors.HexColor("#131B2E")      # Card background
CARD_BORDER = colors.HexColor("#1E293B")  # Card border
CODE_BG = colors.HexColor("#1E1E1E")      # LeetCode editor dark background
CODE_BORDER = colors.HexColor("#333333")  # Code border
CODE_DEFAULT_TEXT = colors.HexColor("#D4D4D4") # Light grey identifier text
TEXT_LIGHT = colors.HexColor("#F8FAFC")   # Headings
TEXT_MUTED = colors.HexColor("#94A3B8")   # Subtitles / meta
DIVIDER_COLOR = colors.HexColor("#1E293B")

# Standard C++ STL & Interview types
STL_TYPES = {
    'vector', 'string', 'pair', 'stack', 'queue', 'map', 'set',
    'unordered_map', 'unordered_set', 'priority_queue', 'deque',
    'list', 'TreeNode', 'ListNode', 'Node', 'Solution', 'int',
    'long', 'char', 'bool', 'float', 'double', 'void', 'size_t'
}

# Syntax Highlighting Colors
SYNTAX_COLORS = {
    Token.Comment.PreprocFile: "#CE9178", # Peach/Orange: <bits/stdc++.h>
    Token.Comment.Preproc: "#9CDCFE",     # Light Blue: #include
    Token.Comment: "#6A9955",             # VS Code Comment Green
    Token.Comment.Single: "#6A9955",
    Token.Comment.Multiline: "#6A9955",
    
    Token.Keyword.Type: "#569CD6",         # Blue: int, void, bool
    Token.Keyword.Constant: "#569CD6",     # Blue: true, false, nullptr
    Token.Keyword: "#C586C0",              # Purple: for, while, return, if, class, public
    
    Token.Name.Class: "#4EC9B0",           # Teal: class names
    Token.Name.Function: "#DCDCAA",        # Yellow: function names
    Token.Name.Builtin: "#4EC9B0",         # Teal: builtins
    Token.Name.Namespace: "#4EC9B0",       # Teal: std
    
    Token.String: "#CE9178",               # Warm Orange: strings
    Token.String.Char: "#CE9178",
    
    Token.Number: "#B5CEA8",               # Soft Green: numbers
    Token.Number.Integer: "#B5CEA8",
    Token.Number.Float: "#B5CEA8",
    
    Token.Operator: "#D4D4D4",
    Token.Punctuation: "#D4D4D4"
}

def highlight_cpp(code):
    """Tokenize C++ code and apply LeetCode editor syntax coloring using ReportLab XML font tags."""
    if not code:
        return ""
    lexer = CppLexer()
    tokens = pygments.lex(code, lexer)
    
    out = []
    for ttype, value in tokens:
        val_esc = html.escape(value)
        if not val_esc:
            continue
            
        # Highlight well-known STL classes / types in Teal / Light Blue
        if ttype in Name and value in STL_TYPES:
            col = "#569CD6" if value in {'int', 'long', 'char', 'bool', 'void', 'double', 'float', 'size_t'} else "#4EC9B0"
            out.append(f'<font color="{col}">{val_esc}</font>')
            continue
            
        col = None
        curr = ttype
        while curr:
            if curr in SYNTAX_COLORS:
                col = SYNTAX_COLORS[curr]
                break
            curr = curr.parent
            
        if col and val_esc.strip():
            out.append(f'<font color="{col}">{val_esc}</font>')
        else:
            out.append(val_esc)
            
    return ''.join(out)

def wrap_code_lines(code, max_len=75):
    """Word-aware line wrapper that wraps at word/punctuation boundaries and preserves indentation."""
    wrapped = []
    for line in code.splitlines():
        line = line.rstrip()
        if len(line) <= max_len:
            wrapped.append(line)
            continue
        indent = len(line) - len(line.lstrip())
        indent_str = ' ' * indent
        subsequent_indent = indent_str + '  '
        sub_lines = textwrap.wrap(
            line,
            width=max_len,
            initial_indent='',
            subsequent_indent=subsequent_indent,
            break_long_words=True,
            break_on_hyphens=False
        )
        wrapped.extend(sub_lines)
    return '\n'.join(wrapped)

def smart_clean_code(code):
    """Normalizes code, unescapes entities, and strips test harness boilerplate."""
    if not code:
        return ""
    code = html.unescape(code)
    code = code.replace('\r\n', '\n').replace('\r', '\n')
    
    # Strip main test harness
    main_match = re.search(r'\n\s*(int|void)\s+main\s*\([^)]*\)\s*\{', code)
    if main_match:
        code = code[:main_match.start()].rstrip()
        
    lines = [l.rstrip() for l in code.splitlines()]
    non_empty = [l for l in lines if l.strip()]
    
    if len(non_empty) <= 40:
        cleaned = []
        prev = False
        for l in lines:
            e = not l.strip()
            if e and prev:
                continue
            cleaned.append(l)
            prev = e
        return '\n'.join(cleaned)
        
    code = re.sub(r'/\*[\s\S]*?\*/', '', code)
    lines = [l.rstrip() for l in code.splitlines() if l.strip()]
    
    if len(lines) > 55:
        code = re.sub(r'//.*$', '', code, flags=re.MULTILINE)
        lines = [l.rstrip() for l in code.splitlines() if l.strip()]
        
    return '\n'.join(lines)

class DarkNumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def _startPage(self):
        super()._startPage()
        self.saveState()
        self.setFillColor(BG_DARK)
        self.rect(0, 0, PAGE_W, PAGE_H, fill=True, stroke=False)
        self.restoreState()

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, total_pages):
        if self._pageNumber == 1:
            return
        
        self.saveState()
        self.setFont("Helvetica-Bold", 6.8)
        self.setFillColor(TEXT_MUTED)
        
        # Header line
        self.setStrokeColor(DIVIDER_COLOR)
        self.setLineWidth(0.6)
        self.line(MARGIN, PAGE_H - MARGIN + 4, PAGE_W - MARGIN, PAGE_H - MARGIN + 4)
        self.drawString(MARGIN, PAGE_H - MARGIN + 7, "STRIVER A2Z DSA SHEET — INTERVIEW PREPARATION (C++)")
        self.drawRightString(PAGE_W - MARGIN, PAGE_H - MARGIN + 7, "LEETCODE THEME • OPTIMAL & BETTER SOLUTIONS")
        
        # Footer line
        self.line(MARGIN, MARGIN - 4, PAGE_W - MARGIN, MARGIN - 4)
        self.setFont("Helvetica", 7.0)
        self.drawString(MARGIN, MARGIN - 13, "takeuforward.org | Striver's A2Z DSA Sheet")
        self.drawRightString(PAGE_W - MARGIN, MARGIN - 13, f"Page {self._pageNumber} of {total_pages}")
        
        self.restoreState()

def generate_pdf(output_pdf_path="striver_better_optimal_solutions.pdf"):
    print("Loading parsed_sheet.json...")
    with open('parsed_sheet.json', 'r', encoding='utf-8') as f:
        data = json.load(f)

    styles = getSampleStyleSheet()

    # Dark Theme Typography
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=24,
        leading=30,
        alignment=TA_CENTER,
        textColor=TEXT_LIGHT,
        spaceAfter=12
    )
    
    subtitle_style = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=11,
        leading=15,
        alignment=TA_CENTER,
        textColor=TEXT_MUTED,
        spaceAfter=30
    )

    prob_title_style = ParagraphStyle(
        'ProbTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=10.5,
        leading=12.5,
        textColor=TEXT_LIGHT
    )

    diff_style = ParagraphStyle(
        'DiffStyle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=10.5,
        alignment=TA_RIGHT
    )

    meta_style = ParagraphStyle(
        'ProbMeta',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.2,
        leading=8.5,
        textColor=TEXT_MUTED
    )

    ex_text_style = ParagraphStyle(
        'ExText',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.0,
        leading=8.8,
        textColor=colors.HexColor("#CBD5E1")
    )

    app_badge_style = ParagraphStyle(
        'AppBadge',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7.5,
        leading=9.5,
        textColor=colors.HexColor('#10B981')
    )

    better_badge_style = ParagraphStyle(
        'BetterBadge',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7.5,
        leading=9.5,
        textColor=colors.HexColor('#60A5FA')
    )

    comp_style = ParagraphStyle(
        'CompStyle',
        parent=styles['Normal'],
        fontName='Helvetica-Oblique',
        fontSize=6.8,
        leading=8.0,
        textColor=colors.HexColor('#94A3B8')
    )

    # Styles for code in LeetCode Dark Editor Theme
    code_1col_style = ParagraphStyle(
        'Code1Col',
        fontName='Courier-Bold',
        fontSize=6.2,
        leading=7.4,
        textColor=CODE_DEFAULT_TEXT,
        backColor=CODE_BG,
        borderColor=CODE_BORDER,
        borderWidth=0.5,
        borderPadding=3.5,
        spaceBefore=1,
        spaceAfter=1
    )

    code_2col_normal_style = ParagraphStyle(
        'Code2ColNormal',
        fontName='Courier-Bold',
        fontSize=5.5,
        leading=6.6,
        textColor=CODE_DEFAULT_TEXT,
        backColor=CODE_BG,
        borderColor=CODE_BORDER,
        borderWidth=0.5,
        borderPadding=2.5,
        spaceBefore=1,
        spaceAfter=1
    )

    code_2col_dense_style = ParagraphStyle(
        'Code2ColDense',
        fontName='Courier-Bold',
        fontSize=4.8,
        leading=5.8,
        textColor=CODE_DEFAULT_TEXT,
        backColor=CODE_BG,
        borderColor=CODE_BORDER,
        borderWidth=0.5,
        borderPadding=2,
        spaceBefore=1,
        spaceAfter=1
    )

    code_2col_tiny_style = ParagraphStyle(
        'Code2ColTiny',
        fontName='Courier-Bold',
        fontSize=4.3,
        leading=5.2,
        textColor=CODE_DEFAULT_TEXT,
        backColor=CODE_BG,
        borderColor=CODE_BORDER,
        borderWidth=0.5,
        borderPadding=1.5,
        spaceBefore=1,
        spaceAfter=1
    )

    story = []

    # 1. Title Cover Page
    story.append(Spacer(1, 140))
    story.append(Paragraph("STRIVER A2Z DSA SHEET", title_style))
    story.append(Paragraph("Ultimate Interview Preparation Guide &mdash; LeetCode Dark Theme", ParagraphStyle('SubBold', parent=title_style, fontSize=15, leading=19, textColor=colors.HexColor('#38BDF8'), spaceAfter=8)))
    story.append(Paragraph("Better & Optimal Solutions in C++ | Exactly 1 Question Per Page", subtitle_style))
    story.append(Spacer(1, 50))

    overview_box_data = [
        [Paragraph("<b>Topic Coverage (Starting from Sorting Techniques):</b>", ParagraphStyle('Ovh', parent=styles['Normal'], fontName='Helvetica-Bold', fontSize=9, leading=12, textColor=TEXT_LIGHT))],
        [Paragraph("""
        &bull; <b>Sorting:</b> Selection, Bubble, Insertion, Merge, Quick Sort, Recursive Sorts<br/>
        &bull; <b>Arrays:</b> Easy, Medium, Hard (Kadane's, Two Sum, Dutch Flag, Boyer-Moore, Inversions)<br/>
        &bull; <b>Binary Search:</b> 1D Arrays, 2D Matrices, Search Space Reduction<br/>
        &bull; <b>Strings:</b> Anagrams, Isomorphic, Palindromes, KMP/Z-function<br/>
        &bull; <b>Linked Lists:</b> Singly, Doubly, Fast-Slow Pointers, Reversal, Flattening<br/>
        &bull; <b>Recursion & Backtracking:</b> Subsets, Combinations, N-Queens, Sudoku<br/>
        &bull; <b>Bit Manipulation:</b> Power Sets, XOR Operations, Single Numbers<br/>
        &bull; <b>Stacks & Queues:</b> Monotonic Stack, Next Greater/Smaller, Sliding Window Max<br/>
        &bull; <b>Sliding Window & 2-Pointers:</b> Longest Substring, Fruit Baskets, Subarrays<br/>
        &bull; <b>Heaps / Priority Queues:</b> Kth Elements, Median from Stream, Merging<br/>
        &bull; <b>Greedy Algorithms:</b> N Meetings, Job Sequencing, Jump Game, Non-overlapping<br/>
        &bull; <b>Binary Trees & BSTs:</b> Traversals, Diameter, LCA, Views, Serialization<br/>
        &bull; <b>Graphs:</b> BFS, DFS, Dijkstra, Bellman-Ford, Floyd-Warshall, Prim's, Kruskal's, Topo<br/>
        &bull; <b>Dynamic Programming:</b> 1D, 2D, Grid, Subsequences, MCM, Stocks, LIS<br/>
        &bull; <b>Tries:</b> Prefix Search, Autocomplete, Max XOR
        """, ParagraphStyle('Ovb', parent=styles['Normal'], fontName='Helvetica', fontSize=8, leading=11, textColor=colors.HexColor('#94A3B8')))],
        [Paragraph("<font color='#10B981'><b>Layout Rule:</b> All Brute Force skipped. Every question has its problem statement and complete syntax-highlighted solution self-contained on its own single page.</font>", ParagraphStyle('Ovr', parent=styles['Normal'], fontName='Helvetica', fontSize=7.5, leading=10, textColor=colors.HexColor('#10B981')))]
    ]
    ov_table = Table(overview_box_data, colWidths=[USABLE_W])
    ov_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), CARD_BG),
        ('BOX', (0,0), (-1,-1), 1, CARD_BORDER),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
        ('RIGHTPADDING', (0,0), (-1,-1), 10),
    ]))
    story.append(ov_table)
    story.append(PageBreak())

    # 2. Iterate Categories from Sorting (Skip Category 0: "Learn the basics")
    categories = data[1:]
    total_processed_problems = 0

    for cat in categories:
        for sub in cat['subcategories']:
            for prob in sub['problems']:
                sols = prob.get('solutions')
                if not sols:
                    continue

                better_app = None
                optimal_app = None
                fallback_apps = []

                for k, v in sols.items():
                    if 'brute' in k.lower() or k == 'Examples':
                        continue
                    code_dict = v.get('code', {})
                    if not code_dict:
                        continue
                    
                    extracted_code = (
                        code_dict.get('cpp') or 
                        code_dict.get('c++') or 
                        code_dict.get('unknown') or 
                        code_dict.get('java') or 
                        code_dict.get('python')
                    )
                    if not extracted_code or not extracted_code.strip():
                        continue

                    app_tuple = (k, v, extracted_code.strip())

                    k_lower = k.lower()
                    if 'optimal' in k_lower or 'optimised' in k_lower or 'optinal' in k_lower:
                        if not optimal_app:
                            optimal_app = app_tuple
                    elif 'better' in k_lower:
                        if not better_app:
                            better_app = app_tuple
                    else:
                        fallback_apps.append(app_tuple)

                # Promote fallback if needed
                if not optimal_app:
                    if better_app:
                        optimal_app = better_app
                        better_app = None
                    elif fallback_apps:
                        optimal_app = fallback_apps[0]
                        if len(fallback_apps) > 1 and not better_app:
                            better_app = fallback_apps[1]

                if not optimal_app and not better_app:
                    continue

                total_processed_problems += 1

                # ==========================================
                # PAGE COMPONENT 1: HEADER TABLE
                # ==========================================
                diff = prob.get('difficulty', 'Medium')
                diff_color = '#10B981' if diff.lower() == 'easy' else ('#F59E0B' if diff.lower() == 'medium' else '#EF4444')
                practice_url = prob.get('leetcode') or prob.get('article') or ''
                
                header_data = [
                    [
                        Paragraph(f"<b>Q{total_processed_problems}. {html.escape(prob['problem_name'].strip())}</b>", prob_title_style),
                        Paragraph(f"<font color='{diff_color}'><b>{diff.upper()}</b></font>", diff_style)
                    ],
                    [
                        Paragraph(f"<b>Topic:</b> {html.escape(cat['category_name'])} &gt; {html.escape(sub['subcategory_name'])}", meta_style),
                        Paragraph(f"<a href='{html.escape(practice_url)}'><font color='#38BDF8'><u>Practice Link</u></font></a>" if practice_url else "", diff_style)
                    ]
                ]
                header_table = Table(header_data, colWidths=[USABLE_W * 0.76, USABLE_W * 0.24])
                header_table.setStyle(TableStyle([
                    ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
                    ('BOTTOMPADDING', (0,0), (-1,-1), 1),
                    ('TOPPADDING', (0,0), (-1,-1), 1),
                    ('LEFTPADDING', (0,0), (-1,-1), 0),
                    ('RIGHTPADDING', (0,0), (-1,-1), 0),
                ]))
                story.append(header_table)
                story.append(Spacer(1, 2))

                # ==========================================
                # PAGE COMPONENT 2: PROBLEM STATEMENT / EXAMPLES BOX
                # ==========================================
                ex_text = sols.get('Examples', {}).get('description', '').strip()
                if not ex_text:
                    ex_text = "Refer to the code implementation and logic below."

                opt_code_raw = optimal_app[2] if optimal_app else ""
                opt_cleaned = smart_clean_code(opt_code_raw)
                opt_lines = len(opt_cleaned.splitlines())
                
                max_chars = 260 if (opt_lines > 55 or better_app) else 500
                if len(ex_text) > max_chars:
                    ex_text = ex_text[:max_chars].rstrip() + "... (cont.)"

                clean_ex = html.escape(html.unescape(ex_text))
                clean_ex = re.sub(r'\b(Example\s*\d*:)', r'<font color="#38BDF8"><b>\1</b></font>', clean_ex)
                clean_ex = re.sub(r'\b(Input:)', r'<font color="#FCD34D"><b>\1</b></font>', clean_ex)
                clean_ex = re.sub(r'\b(Output\s*:)', r'<font color="#4ADE80"><b>\1</b></font>', clean_ex)
                clean_ex = re.sub(r'\b(Explanation:)', r'<font color="#94A3B8"><b>\1</b></font>', clean_ex)
                clean_ex = clean_ex.replace('\n', '<br/>')

                ex_table = Table([[Paragraph(clean_ex, ex_text_style)]], colWidths=[USABLE_W])
                ex_table.setStyle(TableStyle([
                    ('BACKGROUND', (0,0), (-1,-1), CARD_BG),
                    ('BOX', (0,0), (-1,-1), 0.5, CARD_BORDER),
                    ('TOPPADDING', (0,0), (-1,-1), 2.5),
                    ('BOTTOMPADDING', (0,0), (-1,-1), 2.5),
                    ('LEFTPADDING', (0,0), (-1,-1), 6),
                    ('RIGHTPADDING', (0,0), (-1,-1), 6),
                ]))
                story.append(ex_table)
                story.append(Spacer(1, 3))

                # ==========================================
                # PAGE COMPONENT 3: SOLUTIONS AREA (LeetCode Syntax Highlighted XPreformatted)
                # ==========================================
                # CASE 1: Both Better AND Optimal exist!
                if better_app and optimal_app:
                    col_w = (USABLE_W - 6) / 2
                    
                    # Better Column
                    b_name, b_data, b_raw = better_app
                    b_comp = b_data.get('complexity', '').replace('\n', ' ')
                    b_code = smart_clean_code(b_raw)
                    b_lines = b_code.splitlines()
                    b_style = code_2col_tiny_style if (len(b_lines) > 55 or opt_lines > 55) else (code_2col_dense_style if len(b_lines) > 42 else code_2col_normal_style)
                    b_wrapped = wrap_code_lines(b_code, max_len=46)
                    b_highlighted = highlight_cpp(b_wrapped)
                    
                    b_content = [
                        Paragraph(f"<b>[BETTER] {html.escape(b_name)}</b>", better_badge_style),
                        Paragraph(f"<b>Complexity:</b> {html.escape(b_comp[:85])}" if b_comp else "Time: O(N) | Space: O(N)", comp_style),
                        Spacer(1, 1),
                        XPreformatted(b_highlighted, b_style)
                    ]
                    
                    # Optimal Column
                    o_name, o_data, o_raw = optimal_app
                    o_comp = o_data.get('complexity', '').replace('\n', ' ')
                    o_code = smart_clean_code(o_raw)
                    o_lines = o_code.splitlines()
                    o_style = code_2col_tiny_style if (len(o_lines) > 55 or len(b_lines) > 55) else (code_2col_dense_style if len(o_lines) > 42 else code_2col_normal_style)
                    o_wrapped = wrap_code_lines(o_code, max_len=46)
                    o_highlighted = highlight_cpp(o_wrapped)
                    
                    o_content = [
                        Paragraph(f"<b>[OPTIMAL] {html.escape(o_name)}</b>", app_badge_style),
                        Paragraph(f"<b>Complexity:</b> {html.escape(o_comp[:85])}" if o_comp else "Time: O(N) | Space: O(1)", comp_style),
                        Spacer(1, 1),
                        XPreformatted(o_highlighted, o_style)
                    ]
                    
                    two_col_table = Table([[b_content, o_content]], colWidths=[col_w, col_w])
                    two_col_table.setStyle(TableStyle([
                        ('VALIGN', (0,0), (-1,-1), 'TOP'),
                        ('LEFTPADDING', (0,0), (-1,-1), 0),
                        ('RIGHTPADDING', (0,0), (-1,-1), 0),
                        ('TOPPADDING', (0,0), (-1,-1), 0),
                        ('BOTTOMPADDING', (0,0), (-1,-1), 0),
                    ]))
                    story.append(two_col_table)

                # CASE 2: Single Approach (Optimal or Approach)
                else:
                    a_name, a_data, a_raw = optimal_app
                    a_comp = a_data.get('complexity', '').replace('\n', ' ')
                    a_code = smart_clean_code(a_raw)
                    lines = a_code.splitlines()
                    
                    badge_title = f"<b>[OPTIMAL SOLUTION] {html.escape(a_name)}</b>"
                    if a_comp:
                        badge_title += f" &mdash; <font color='#94A3B8'>{html.escape(a_comp[:110])}</font>"
                    story.append(Paragraph(badge_title, app_badge_style))
                    story.append(Spacer(1, 1.5))
                    
                    # If very long (> 80 lines), split into 3 side-by-side columns!
                    if len(lines) > 80:
                        c_len = (len(lines) + 2) // 3
                        p1 = '\n'.join(lines[:c_len])
                        p2 = '\n'.join(lines[c_len:2*c_len])
                        p3 = '\n'.join(lines[2*c_len:])
                        
                        col_w = (USABLE_W - 8) / 3
                        w1 = wrap_code_lines(p1, max_len=36)
                        w2 = wrap_code_lines(p2, max_len=36)
                        w3 = wrap_code_lines(p3, max_len=36)
                        
                        three_col_table = Table([[
                            XPreformatted(highlight_cpp(w1), code_2col_dense_style),
                            XPreformatted(highlight_cpp(w2), code_2col_dense_style),
                            XPreformatted(highlight_cpp(w3), code_2col_dense_style)
                        ]], colWidths=[col_w, col_w, col_w])
                        three_col_table.setStyle(TableStyle([
                            ('VALIGN', (0,0), (-1,-1), 'TOP'),
                            ('LEFTPADDING', (0,0), (-1,-1), 0),
                            ('RIGHTPADDING', (0,0), (-1,-1), 0),
                            ('TOPPADDING', (0,0), (-1,-1), 0),
                            ('BOTTOMPADDING', (0,0), (-1,-1), 0),
                        ]))
                        story.append(three_col_table)
                    # If lines > 38, split into 2 side-by-side columns
                    elif len(lines) > 38:
                        mid = (len(lines) + 1) // 2
                        left_code = '\n'.join(lines[:mid])
                        right_code = '\n'.join(lines[mid:])
                        
                        col_w = (USABLE_W - 6) / 2
                        curr_style = code_2col_tiny_style if len(lines) > 65 else (code_2col_dense_style if len(lines) > 48 else code_2col_normal_style)
                        left_wrapped = wrap_code_lines(left_code, max_len=46)
                        right_wrapped = wrap_code_lines(right_code, max_len=46)
                        
                        code_table = Table([[
                            XPreformatted(highlight_cpp(left_wrapped), curr_style),
                            XPreformatted(highlight_cpp(right_wrapped), curr_style)
                        ]], colWidths=[col_w, col_w])
                        code_table.setStyle(TableStyle([
                            ('VALIGN', (0,0), (-1,-1), 'TOP'),
                            ('LEFTPADDING', (0,0), (-1,-1), 0),
                            ('RIGHTPADDING', (0,0), (-1,-1), 0),
                            ('TOPPADDING', (0,0), (-1,-1), 0),
                            ('BOTTOMPADDING', (0,0), (-1,-1), 0),
                        ]))
                        story.append(code_table)
                    else:
                        wrapped = wrap_code_lines(a_code, max_len=78)
                        story.append(XPreformatted(highlight_cpp(wrapped), code_1col_style))

                # CRITICAL: Exactly 1 PageBreak per Question!
                story.append(PageBreak())

    print(f"Total problems prepared: {total_processed_problems}")
    print("Building full LeetCode Dark Theme PDF document with DarkNumberedCanvas...")
    doc = SimpleDocTemplate(
        output_pdf_path,
        pagesize=letter,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=MARGIN
    )

    doc.build(story, canvasmaker=DarkNumberedCanvas)
    print(f"SUCCESS: Document built and saved to {output_pdf_path}")
    return total_processed_problems

if __name__ == '__main__':
    generate_pdf()
