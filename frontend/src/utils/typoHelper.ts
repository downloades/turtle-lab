export interface TypoHint {
  lineNumber: number; // 1-indexed in student code
  columnStart?: number;
  columnEnd?: number;
  studentLine: string;
  expectedLine: string;
  hintMessage: string;
  diffType: 'typo' | 'missing_char' | 'indent' | 'syntax' | 'missing_line' | 'extra_line';
  suspectedWord?: string;
  suggestedWord?: string;
}

export interface PythonErrorInfo {
  lineNumber: number | null;
  errorType: string;
  originalMessage: string;
  friendlyTitle: string;
  friendlyExplanation: string;
  suggestion: string;
  suspectedWord?: string;
  suggestedWord?: string;
}

// Common Python & Turtle typing mistakes by Korean students
export const COMMON_PY_TYPOS: Record<string, string> = {
  // Built-in functions & statements
  pritn: 'print',
  prnt: 'print',
  prnit: 'print',
  pirnt: 'print',
  prin: 'print',
  prtint: 'print',
  inptu: 'input',
  iput: 'input',
  inpt: 'input',
  whiel: 'while',
  whil: 'while',
  wihle: 'while',
  fro: 'for',
  improt: 'import',
  imprt: 'import',
  raneg: 'range',
  ragne: 'range',
  rnage: 'range',
  rnge: 'range',
  lengh: 'len',
  lenght: 'len',
  ture: 'True',
  treu: 'True',
  flse: 'False',
  fales: 'False',
  flase: 'False',
  none: 'None',
  retrun: 'return',
  retun: 'return',
  retutn: 'return',
  defualt: 'default',
  elffi: 'elif',
  esle: 'else',
  braek: 'break',
  contineu: 'continue',

  // Turtle library and common methods
  turtel: 'turtle',
  turle: 'turtle',
  totle: 'turtle',
  tutle: 'turtle',
  forwad: 'forward',
  forwrd: 'forward',
  foward: 'forward',
  forword: 'forward',
  bacward: 'backward',
  backwrd: 'backward',
  bakward: 'backward',
  rigt: 'right',
  rigth: 'right',
  rihgt: 'right',
  letf: 'left',
  lft: 'left',
  colro: 'color',
  colour: 'color',
  cricle: 'circle',
  circl: 'circle',
  cirlce: 'circle',
  penu: 'penup',
  penpu: 'penup',
  pendwn: 'pendown',
  pendonw: 'pendown',
  sped: 'speed',
  seepd: 'speed',
  bgcolr: 'bgcolor',
  bgclor: 'bgcolor',
  begn_fill: 'begin_fill',
  endfill: 'end_fill',
  pencolr: 'pencolor',
  fillcolr: 'fillcolor',
  penszie: 'pensize',
  hideturtel: 'hideturtle',
  showturtel: 'showturtle',
};

function stripComment(line: string): string {
  // Strictly preserve '#' if it is inside quotes (e.g. hex colors '#2563eb' or "#10b981")
  return line.replace(/(?<!['"])(#[^"'\n]*)$/, '').trimEnd();
}

/**
 * Parses Python error tracebacks from Skulpt / Pyodide into student-friendly Korean explanations.
 */
export function parsePythonError(rawError: string, studentCode?: string): PythonErrorInfo | null {
  if (!rawError || !rawError.trim()) return null;

  const sLines = (studentCode || '').replace(/\r\n/g, '\n').split('\n');

  // Extract line number: [N번째 줄] or line N or on line N
  let lineNumber: number | null = null;
  const lineMatch = rawError.match(/\[(\d+)번째\s*줄\]/) ||
                    rawError.match(/line\s+(\d+)/i) ||
                    rawError.match(/줄\s+(\d+)/i) ||
                    rawError.match(/on\s+line\s+(\d+)/i);
  if (lineMatch) {
    lineNumber = parseInt(lineMatch[1], 10);
  }

  const studentLine = (lineNumber && sLines[lineNumber - 1]) ? sLines[lineNumber - 1] : '';

  // 1. NameError: name '...' is not defined
  const nameMatch = rawError.match(/NameError:\s*name\s*['"](\w+)['"]\s*is\s*not\s*defined/i);
  if (nameMatch) {
    const unknownWord = nameMatch[1];
    const lowerWord = unknownWord.toLowerCase();
    const suggested = COMMON_PY_TYPOS[lowerWord];

    if (suggested) {
      return {
        lineNumber,
        errorType: 'NameError',
        originalMessage: rawError,
        friendlyTitle: `🚨 철자 오타 감지: '${unknownWord}'`,
        friendlyExplanation: `'${unknownWord}'(은)는 정의되지 않은 단어입니다. 혹시 '${suggested}'을(를) 입력하려고 하셨나요?`,
        suggestion: `'${unknownWord}' ➔ '${suggested}'(으)로 철자를 수정해보세요!`,
        suspectedWord: unknownWord,
        suggestedWord: suggested,
      };
    }

    return {
      lineNumber,
      errorType: 'NameError',
      originalMessage: rawError,
      friendlyTitle: `🚨 알 수 없는 이름(변수/함수): '${unknownWord}'`,
      friendlyExplanation: `'${unknownWord}'라는 변수나 함수가 정의되지 않았거나 오타가 있습니다.`,
      suggestion: `변수 이름을 만들기 전에 먼저 값을 대입(예: ${unknownWord} = 10)했는지, 또는 철자가 올바른지 확인해보세요.`,
      suspectedWord: unknownWord,
    };
  }

  // 2. SyntaxError: invalid syntax / bad input
  if (rawError.includes('SyntaxError')) {
    // Check specific patterns on the error line
    if (studentLine) {
      // Full-width (Korean) quotes or colons
      if (/[“”‘’]/.test(studentLine)) {
        return {
          lineNumber,
          errorType: 'SyntaxError',
          originalMessage: rawError,
          friendlyTitle: '🚨 특수 따옴표(전각 문자) 오류',
          friendlyExplanation: '한글 워드/한글 자판 특수 따옴표(“ ” ‘ ’)가 포함되어 파이썬이 인식하지 못합니다.',
          suggestion: '영문 키보드 상태에서 기본 따옴표(\' 또는 ")로 다시 입력해주세요.',
        };
      }
      if (/：/.test(studentLine)) {
        return {
          lineNumber,
          errorType: 'SyntaxError',
          originalMessage: rawError,
          friendlyTitle: '🚨 특수 콜론(전각 콜론) 오류',
          friendlyExplanation: '한글 특수문자 콜론(：)이 입력되어 파이썬 문법 오류가 발생했습니다.',
          suggestion: '영문 키보드로 기본 반각 콜론(:)을 입력해주세요.',
        };
      }
      if (studentLine.trim().endsWith(';')) {
        return {
          lineNumber,
          errorType: 'SyntaxError',
          originalMessage: rawError,
          friendlyTitle: '🚨 기호 오류 (세미콜론 ; 사용됨)',
          friendlyExplanation: '파이썬 조건문이나 반복문 끝에는 세미콜론(;)이 아닌 콜론(:)을 사용해야 합니다.',
          suggestion: '줄 끝의 세미콜론(;)을 콜론(:)으로 바꿔주세요.',
        };
      }
      if (/\b(for|while|if|elif|else|def|class)\b/.test(studentLine) && !studentLine.trim().endsWith(':')) {
        return {
          lineNumber,
          errorType: 'SyntaxError',
          originalMessage: rawError,
          friendlyTitle: '🚨 문장 끝 콜론(:) 기호 누락',
          friendlyExplanation: 'for, while, if, def 등의 문장 끝에는 반드시 쌍점(콜론, :)이 있어야 합니다.',
          suggestion: '해당 줄 맨 끝에 콜론(:) 기호를 붙여주세요!',
        };
      }
      if ((studentLine.match(/\(/g) || []).length !== (studentLine.match(/\)/g) || []).length) {
        return {
          lineNumber,
          errorType: 'SyntaxError',
          originalMessage: rawError,
          friendlyTitle: '🚨 괄호 () 짝 불일치',
          friendlyExplanation: '열린 괄호 ( 와 닫힌 괄호 ) 의 개수가 일치하지 않습니다.',
          suggestion: '열고 닫는 괄호의 짝이 모두 맞는지 확인해주세요.',
        };
      }
      if (/if\s+[^=!<>\n]+=[^=]/.test(studentLine)) {
        return {
          lineNumber,
          errorType: 'SyntaxError',
          originalMessage: rawError,
          friendlyTitle: '🚨 비교 연산자(= vs ==) 오류',
          friendlyExplanation: 'if 조건문에서 같은지 비교할 때는 등호 2개(==)를 사용해야 합니다.',
          suggestion: '단일 등호(=) 대신 상등 연산자(==)를 사용해보세요.',
        };
      }
    }

    return {
      lineNumber,
      errorType: 'SyntaxError',
      originalMessage: rawError,
      friendlyTitle: '🚨 파이썬 문법(Syntax) 오류',
      friendlyExplanation: '파이썬 문법 규칙에 맞지 않는 기호나 단어가 작성되었습니다.',
      suggestion: '괄호 (), 따옴표 \'\', 콜론 : 기호가 알맞게 닫혀 있는지 확인해보세요.',
    };
  }

  // 3. IndentationError: expected an indented block
  if (rawError.includes('IndentationError')) {
    return {
      lineNumber,
      errorType: 'IndentationError',
      originalMessage: rawError,
      friendlyTitle: '🚨 들여쓰기(Indentation) 오류',
      friendlyExplanation: 'if, for, while, def 다음 줄은 반드시 스페이스 4칸(또는 Tab)으로 안쪽으로 들여써야 합니다.',
      suggestion: '오류가 난 줄의 맨 앞에서 Tab 키를 눌러 들여쓰기를 맞춰주세요!',
    };
  }

  // 4. TypeError: unsupported operand / missing argument
  if (rawError.includes('TypeError')) {
    if (rawError.includes('can only concatenate str') || rawError.includes('unsupported operand')) {
      return {
        lineNumber,
        errorType: 'TypeError',
        originalMessage: rawError,
        friendlyTitle: '🚨 자료형(Type) 연산 오류',
        friendlyExplanation: '글자(문자열)와 숫자는 + 기호로 바로 합칠 수 없습니다.',
        suggestion: '숫자를 str(숫자)로 감싸 글자로 바꾸거나, print(글자, 숫자)처럼 쉼표(,)를 사용해보세요.',
      };
    }
    return {
      lineNumber,
      errorType: 'TypeError',
      originalMessage: rawError,
      friendlyTitle: '🚨 잘못된 자료형(TypeError) 전달',
      friendlyExplanation: '함수에 전달된 값의 개수나 종류(숫자/문자)가 올바르지 않습니다.',
      suggestion: '함수가 요구하는 괄호 안의 입력값(매개변수) 형식을 확인해보세요.',
    };
  }

  // 5. ZeroDivisionError
  if (rawError.includes('ZeroDivisionError')) {
    return {
      lineNumber,
      errorType: 'ZeroDivisionError',
      originalMessage: rawError,
      friendlyTitle: '🚨 0으로 나누기 오류 (ZeroDivisionError)',
      friendlyExplanation: '수학 및 파이썬에서는 숫자를 0으로 나눌 수 없습니다.',
      suggestion: '나누는 값(/, //, %)의 분모가 0이 되지 않도록 값을 확인해보세요.',
    };
  }

  // 6. IndexError
  if (rawError.includes('IndexError')) {
    return {
      lineNumber,
      errorType: 'IndexError',
      originalMessage: rawError,
      friendlyTitle: '🚨 리스트 인덱스 범위 초과 (IndexError)',
      friendlyExplanation: '리스트에 들어 있는 항목 개수보다 더 큰 순번(인덱스)을 불러오려고 했습니다.',
      suggestion: '리스트의 크기를 넘지 않는 번호를 지정했는지 확인해보세요. (순번은 0번부터 시작합니다)',
    };
  }

  // 7. AttributeError
  if (rawError.includes('AttributeError')) {
    const attrMatch = rawError.match(/object\s*has\s*no\s*attribute\s*['"](\w+)['"]/i);
    const attrWord = attrMatch ? attrMatch[1] : '';
    const suggested = attrWord ? COMMON_PY_TYPOS[attrWord.toLowerCase()] : null;

    if (suggested) {
      return {
        lineNumber,
        errorType: 'AttributeError',
        originalMessage: rawError,
        friendlyTitle: `🚨 함수/속성 이름 오타: '${attrWord}'`,
        friendlyExplanation: `'${attrWord}'라는 기능은 없습니다. 혹시 '${suggested}'을(를) 입력하려고 하셨나요?`,
        suggestion: `'${attrWord}' ➔ '${suggested}'(으)로 수정해보세요!`,
        suspectedWord: attrWord,
        suggestedWord: suggested,
      };
    }

    return {
      lineNumber,
      errorType: 'AttributeError',
      originalMessage: rawError,
      friendlyTitle: '🚨 없는 함수/기능 호출 (AttributeError)',
      friendlyExplanation: '해당 객체(모듈/변수)에서 지원하지 않는 함수 이름을 불렀거나 오타가 있습니다.',
      suggestion: '점(.) 뒤에 작성한 함수 이름의 철자와 대소문자가 맞는지 확인해보세요.',
    };
  }

  // 8. Timeout / Infinite loop
  if (rawError.includes('시간 초과') || rawError.includes('무한 루프')) {
    return {
      lineNumber: null,
      errorType: 'TimeoutError',
      originalMessage: rawError,
      friendlyTitle: '⏱️ 실행 시간 초과 (무한 루프 가능성)',
      friendlyExplanation: '코드가 15초 이상 멈추지 않고 계속 실행 중입니다. while 조건이 끝나지 않거나 반복 횟수가 너무 많습니다.',
      suggestion: 'while 반복문의 종료 조건(변수 증가식 등)이 빠지지 않았는지 확인해보세요.',
    };
  }

  return {
    lineNumber,
    errorType: 'RuntimeError',
    originalMessage: rawError,
    friendlyTitle: '🚨 파이썬 실행 오류',
    friendlyExplanation: rawError,
    suggestion: '오류가 발생한 줄의 코드 철자와 기호를 다시 한 번 살펴보세요.',
  };
}

/**
 * Smart Typo and Discrepancy Finder.
 * Compares student code with the mission/solution printout code,
 * or analyzes the student's own code for syntax issues.
 * Adaptively handles structural differences ("답안과 달라도") without false-positive line locks.
 */
export function findTypoHint(
  studentCode: string,
  solutionCode?: string | null,
  syntaxError?: string | null
): TypoHint | null {
  const normStudent = (studentCode || '').replace(/\r\n/g, '\n');
  const sLines = normStudent.split('\n');

  // 1. If there's an explicit Python runtime/syntax error, diagnose it directly on student's line!
  if (syntaxError) {
    const parsedErr = parsePythonError(syntaxError, studentCode);
    if (parsedErr && parsedErr.lineNumber && parsedErr.lineNumber <= sLines.length) {
      const errLine = parsedErr.lineNumber;
      const sLine = sLines[errLine - 1] || '';
      let colStart: number | undefined;
      let colEnd: number | undefined;

      if (parsedErr.suspectedWord) {
        const idx = sLine.indexOf(parsedErr.suspectedWord);
        if (idx >= 0) {
          colStart = idx + 1;
          colEnd = idx + 1 + parsedErr.suspectedWord.length;
        }
      }

      return {
        lineNumber: errLine,
        columnStart: colStart,
        columnEnd: colEnd,
        studentLine: sLine.trim(),
        expectedLine: parsedErr.suggestedWord ? `추천 수정: ${parsedErr.suggestedWord}` : '',
        hintMessage: `${parsedErr.friendlyTitle} - ${parsedErr.suggestion}`,
        diffType: 'syntax',
        suspectedWord: parsedErr.suspectedWord,
        suggestedWord: parsedErr.suggestedWord,
      };
    }
  }

  // 2. Scan entire student code for obvious Python typo tokens without needing solution code!
  for (let i = 0; i < sLines.length; i++) {
    const rawLine = sLines[i];
    if (rawLine.trim().startsWith('#')) continue; // Strictly ignore full comment lines
    const cleanLine = stripComment(rawLine);
    if (!cleanLine.trim()) continue;

    // Check Korean fullwidth characters
    const fullwidthQuoteMatch = cleanLine.match(/[“”‘’]/);
    if (fullwidthQuoteMatch && fullwidthQuoteMatch.index !== undefined) {
      return {
        lineNumber: i + 1,
        columnStart: fullwidthQuoteMatch.index + 1,
        columnEnd: fullwidthQuoteMatch.index + 2,
        studentLine: cleanLine.trim(),
        expectedLine: '기본 영문 따옴표 (\' 또는 ")',
        hintMessage: '한글 특수 따옴표(“ ” ‘ ’) 대신 영문 따옴표(\' 또는 ")를 입력해야 해요!',
        diffType: 'typo',
      };
    }

    const fullwidthColonMatch = cleanLine.match(/：/);
    if (fullwidthColonMatch && fullwidthColonMatch.index !== undefined) {
      return {
        lineNumber: i + 1,
        columnStart: fullwidthColonMatch.index + 1,
        columnEnd: fullwidthColonMatch.index + 2,
        studentLine: cleanLine.trim(),
        expectedLine: '기본 영문 쌍점 (:)',
        hintMessage: '한글 특수문자 콜론(：) 대신 영문 콜론(:)을 입력해야 해요!',
        diffType: 'typo',
      };
    }

    // Check token typos against dictionary
    const words = cleanLine.match(/\b[a-zA-Z_]\w*\b/g) || [];
    for (const w of words) {
      const lower = w.toLowerCase();
      const suggested = COMMON_PY_TYPOS[lower];
      if (suggested && w !== suggested) {
        const colIdx = cleanLine.indexOf(w);
        return {
          lineNumber: i + 1,
          columnStart: colIdx >= 0 ? colIdx + 1 : 1,
          columnEnd: colIdx >= 0 ? colIdx + 1 + w.length : 1,
          studentLine: cleanLine.trim(),
          expectedLine: suggested,
          hintMessage: `'${w}' 오타가 있어요! '${suggested}'(으)로 수정해보세요!`,
          diffType: 'typo',
          suspectedWord: w,
          suggestedWord: suggested,
        };
      }
    }

    // Check missing colon on control flow lines
    const trimmed = cleanLine.trim();
    if (/^(for|while|if|elif|else|def|class)\b/.test(trimmed) && !trimmed.endsWith(':')) {
      if (trimmed.endsWith(';')) {
        return {
          lineNumber: i + 1,
          columnStart: cleanLine.lastIndexOf(';') + 1,
          columnEnd: cleanLine.lastIndexOf(';') + 2,
          studentLine: trimmed,
          expectedLine: '줄 끝에 :',
          hintMessage: '줄 끝에 세미콜론(;) 대신 콜론(:)을 입력해야 해요!',
          diffType: 'typo',
        };
      }
      return {
        lineNumber: i + 1,
        columnStart: cleanLine.length + 1,
        columnEnd: cleanLine.length + 2,
        studentLine: trimmed,
        expectedLine: `${trimmed}:`,
        hintMessage: '줄 끝에 쌍점(콜론, :) 기호가 빠졌어요!',
        diffType: 'missing_char',
      };
    }
  }

  // If no solution code is provided, we're done
  if (!solutionCode || !solutionCode.trim()) {
    return null;
  }

  // 3. Smart Non-Rigid Alignment against Solution Code ("답안과 달라도 유연하게")
  const normSolution = solutionCode.replace(/\r\n/g, '\n');
  const eLines = normSolution.split('\n');

  // Filter out pure blank/comment lines while retaining original line indices
  interface ActiveLine {
    origLineNum: number;
    text: string;
    clean: string;
  }

  const sActive: ActiveLine[] = [];
  sLines.forEach((l, idx) => {
    if (l.trim().startsWith('#')) return; // Ignore full comments
    const c = stripComment(l).trim();
    if (c) sActive.push({ origLineNum: idx + 1, text: l, clean: c });
  });

  const eActive: ActiveLine[] = [];
  eLines.forEach((l, idx) => {
    if (l.trim().startsWith('#')) return; // Ignore full comments
    const c = stripComment(l).trim();
    if (c) eActive.push({ origLineNum: idx + 1, text: l, clean: c });
  });

  if (sActive.length === 0 && eActive.length > 0) {
    let firstEditableLine = 1;
    for (let i = 0; i < sLines.length; i++) {
      if (!sLines[i].trim().startsWith('#')) {
        firstEditableLine = i + 1;
        break;
      }
    }
    return {
      lineNumber: firstEditableLine,
      studentLine: '',
      expectedLine: eActive[0].clean,
      hintMessage: `아직 코드가 작성되지 않았어요. 시작 코드 '${eActive[0].clean}'을(를) 작성해보세요!`,
      diffType: 'missing_line',
    };
  }

  // Check turtle variable alias (e.g., student used "turtle = turtle.Turtle()" or "pen = turtle.Turtle()")
  let studentTurtleVar = 't';
  let solutionTurtleVar = 't';

  for (const s of sActive) {
    const m = s.clean.match(/^([a-zA-Z_]\w*)\s*=\s*turtle\.Turtle\(\)/);
    if (m) {
      studentTurtleVar = m[1];
      break;
    }
  }
  for (const e of eActive) {
    const m = e.clean.match(/^([a-zA-Z_]\w*)\s*=\s*turtle\.Turtle\(\)/);
    if (m) {
      solutionTurtleVar = m[1];
      break;
    }
  }

  const normalizeAliases = (line: string, turtleVar: string) => {
    let res = line;
    if (turtleVar !== 't') {
      res = res.replace(new RegExp(`\\b${turtleVar}\\.`, 'g'), 't.');
    }
    // Normalize quotes ' vs "
    res = res.replace(/'/g, '"');
    // Normalize spaces around operators
    res = res.replace(/\s*([=+\-*/,()])\s*/g, '$1');
    return res;
  };

  // Compare active lines using best-match sliding search
  let eIdx = 0;
  for (let sIdx = 0; sIdx < sActive.length; sIdx++) {
    const sItem = sActive[sIdx];
    const sNorm = normalizeAliases(sItem.clean, studentTurtleVar);

    // Look for matching or similar line in expected list from current eIdx
    let matchedEIdx = -1;
    for (let search = eIdx; search < Math.min(eIdx + 3, eActive.length); search++) {
      const eNorm = normalizeAliases(eActive[search].clean, solutionTurtleVar);
      if (sNorm === eNorm) {
        matchedEIdx = search;
        break;
      }
    }

    if (matchedEIdx >= 0) {
      eIdx = matchedEIdx + 1;
      continue;
    }

    // If not exact match, check if current sItem is a close variation of eActive[eIdx]
    if (eIdx < eActive.length) {
      const eItem = eActive[eIdx];
      const eNorm = normalizeAliases(eItem.clean, solutionTurtleVar);

      // Check number token discrepancy (e.g., forward(900) vs forward(90))
      const sNums = sNorm.match(/\b\d+\b/g) || [];
      const eNums = eNorm.match(/\b\d+\b/g) || [];

      if (sNums.length > 0 && eNums.length > 0 && sNums.join(',') !== eNums.join(',')) {
        // Compare functions
        const sFunc = sNorm.replace(/\d+/g, '#');
        const eFunc = eNorm.replace(/\d+/g, '#');

        if (sFunc === eFunc) {
          const wrongNum = sNums[0];
          const rightNum = eNums[0];
          if (wrongNum && rightNum) {
            const colIdx = sItem.text.indexOf(wrongNum);
            return {
              lineNumber: sItem.origLineNum,
              columnStart: colIdx >= 0 ? colIdx + 1 : 1,
              columnEnd: colIdx >= 0 ? colIdx + 1 + wrongNum.length : 1,
              studentLine: sItem.clean,
              expectedLine: eItem.clean,
              hintMessage: `숫자 수치가 달라요! '${wrongNum}' 대신 '${rightNum}'(으)로 입력해보세요!`,
              diffType: 'typo',
            };
          }
        }
      }

      // Check parenthesis mismatch
      const sOpen = (sItem.clean.match(/\(/g) || []).length;
      const sClose = (sItem.clean.match(/\)/g) || []).length;
      if (sOpen > sClose) {
        return {
          lineNumber: sItem.origLineNum,
          columnStart: sItem.text.length + 1,
          studentLine: sItem.clean,
          expectedLine: eItem.clean,
          hintMessage: "닫는 괄호 ')' 기호가 빠졌어요!",
          diffType: 'missing_char',
        };
      }
    }
  }

  return null;
}
