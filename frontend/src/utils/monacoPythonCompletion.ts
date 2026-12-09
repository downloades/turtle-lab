/**
 * Python & Turtle Complete IntelliSense & Autocomplete Provider for Monaco Editor
 * Provides extensive autocomplete for:
 * 1. Python CLI Built-ins & High-Frequency I/O Snippets (print, input, map, split, f-strings, etc.)
 * 2. Python Keywords, Control Flow & Algorithm Snippets (for, while, if/elif/else, def, gugudan, sum, etc.)
 * 3. Python Data Structure Methods (String, List, Dict, Set)
 * 4. Standard Libraries (random, math)
 * 5. Turtle Graphics API (forward, right, color, circle, etc.)
 * 6. Web/Turtle Color Names
 */

let isRegistered = false;

export interface PythonCompletionContext {
  executionMode?: 'gui' | 'text' | string | null;
  lessonTitle?: string | null;
  lessonDescription?: string | null;
  hints?: string | null;
  starterCode?: string | null;
  solutionCode?: string | null;
  inputExample?: string | null;
  outputExample?: string | null;
}

let currentCompletionContext: PythonCompletionContext = {
  executionMode: 'gui',
};

export function setPythonCompletionContext(context: PythonCompletionContext) {
  currentCompletionContext = { ...currentCompletionContext, ...context };
}

export function getPythonCompletionContext(): PythonCompletionContext {
  return currentCompletionContext;
}

/**
 * 문제 제목, 설명, 힌트, 입출력 예시 키워드를 분석하여 현재 문제에 가장 적합한 맞춤형 추천 스니펫을 생성합니다.
 */
function getProblemSpecificSnippets(context: PythonCompletionContext, monaco: any, range: any) {
  const suggestions: any[] = [];
  const textCorpus = [
    context.lessonTitle || '',
    context.lessonDescription || '',
    context.hints || '',
    context.starterCode || '',
    context.inputExample || '',
    context.outputExample || '',
  ].join(' ').toLowerCase();

  const isCLI = context.executionMode === 'text';
  let recIndex = 1;

  const pushRec = (label: string, insertText: string, detail: string, doc: string) => {
    suggestions.push({
      label: `🎯 [문제추천] ${label}`,
      kind: monaco.languages.CompletionItemKind.Snippet,
      insertText,
      insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
      detail: `[문제 맞춤] ${detail}`,
      documentation: `📌 현재 문제 맞춤 추천 스니펫:\n\n${doc}`,
      range,
      sortText: `0_00_${String(recIndex++).padStart(2, '0')}`,
    });
  };

  // 1. 입출력 감지 (입력 예시가 존재하거나 입력 키워드가 있는 경우)
  if (isCLI && (Boolean(context.inputExample?.trim()) || /입력|input|정수|숫자/.test(textCorpus))) {
    const hasMultipleInputs = context.inputExample && (context.inputExample.includes(' ') || context.inputExample.includes('\n'));
    if (hasMultipleInputs) {
      pushRec(
        'map(int, input().split())',
        '${1:a}, ${2:b} = map(int, input().split())',
        '한 줄에 정수 여러 개 입력받기',
        '공백으로 구분된 여러 개의 정수를 입력받아 각각 변수에 저장합니다.\n예: a, b = map(int, input().split())'
      );
      pushRec(
        'list(map(int, input().split()))',
        '${1:nums} = list(map(int, input().split()))',
        '한 줄에 여러 정수를 리스트로 입력받기',
        '공백으로 구분된 여러 정수를 입력받아 정수 리스트로 만듭니다.\n예: nums = list(map(int, input().split()))'
      );
    } else {
      pushRec(
        'int(input())',
        '${1:n} = int(input("${2:숫자를 입력하세요: }"))',
        '정수 1개 입력받기',
        '사용자로부터 정수 숫자 하나를 입력받아 변수에 저장합니다.\n예: n = int(input())'
      );
      pushRec(
        'input()',
        '${1:text} = input("${2:문자열 입력: }")',
        '문자열 1줄 입력받기',
        '사용자로부터 한 줄의 문자열을 입력받습니다.\n예: s = input()'
      );
    }
  }

  // 2. 구구단
  if (/구구단|gugudan|곱셈표|단/.test(textCorpus)) {
    pushRec(
      '구구단 1단 출력 (for)',
      'dan = ${1:2}\nfor i in range(1, 10):\n    print(f"{dan} x {i} = {dan * i}")',
      '지정된 단 구구단 출력',
      '지정된 단의 구구단을 1부터 9까지 계산하여 출력합니다.'
    );
    pushRec(
      '구구단 전체 2~9단 (이중 for)',
      'for dan in range(2, 10):\n    print(f"--- {dan}단 ---")\n    for i in range(1, 10):\n        print(f"{dan} x {i} = {dan * i}")\n    print()',
      '2단부터 9단까지 전체 구구단 출력',
      '이중 반복문(nested loop)을 사용하여 전체 구구단을 출력합니다.'
    );
  }

  // 3. 홀수, 짝수, 배수, 나머지
  if (/짝수|홀수|배수|나머지|%/.test(textCorpus)) {
    pushRec(
      '짝수/홀수 판별 (if % 2)',
      'if ${1:num} % 2 == 0:\n    print("${2:짝수}")\nelse:\n    print("${3:홀수}")',
      '2로 나눈 나머지로 짝수/홀수 분기',
      '숫자를 2로 나눈 나머지가 0이면 짝수, 아니면 홀수로 판별합니다.'
    );
    pushRec(
      'K의 배수 판별 (if % k == 0)',
      'if ${1:num} % ${2:3} == 0:\n    print(f"{${1:num}}은(는) ${2:3}의 배수입니다.")',
      '어떤 수가 K의 배수인지 확인',
      'num % k == 0 조건을 검사합니다.'
    );
  }

  // 4. 누적합, 평균, 총점
  if (/합|합계|평균|총점|sum|average/.test(textCorpus)) {
    pushRec(
      '1부터 n까지의 누적합 (for)',
      'total = 0\nfor i in range(1, ${1:n} + 1):\n    total += i\nprint(f"합계: {total}")',
      '누적 합계 계산',
      '1부터 n까지 숫자를 더하여 총합을 구합니다.'
    );
    pushRec(
      '리스트 합계와 평균 (sum & len)',
      'total = sum(${1:nums})\navg = total / len(${1:nums})\nprint(f"합계: {total}, 평균: {avg}")',
      '내장 sum() 함수와 len()으로 평균 계산',
      '리스트의 모든 원소 합과 평균을 계산합니다.'
    );
  }

  // 5. 최댓값, 최솟값
  if (/최대|최소|max|min|가장 큰|가장 작은/.test(textCorpus)) {
    pushRec(
      '최댓값과 최솟값 구하기 (max & min)',
      'max_val = max(${1:nums})\nmin_val = min(${1:nums})\nprint(f"최댓값: {max_val}, 최솟값: {min_val}")',
      '내장 max, min 함수로 극값 탐색',
      '리스트에서 가장 큰 값과 가장 작은 값을 찾습니다.'
    );
  }

  // 6. 별 찍기, 삼각형, 피라미드 패턴
  if (/별|star|삼각형|피라미드|패턴/.test(textCorpus)) {
    pushRec(
      '직각삼각형 별 찍기 (for)',
      'for i in range(1, ${1:n} + 1):\n    print("*" * i)',
      '1줄부터 n줄까지 별 증가 출력',
      '문자열 곱셈을 활용하여 직각삼각형 모양으로 별을 출력합니다.'
    );
    pushRec(
      '피라미드 별 찍기',
      'for i in range(1, ${1:n} + 1):\n    spaces = " " * (${1:n} - i)\n    stars = "*" * (2 * i - 1)\n    print(spaces + stars)',
      '가운데 정렬된 피라미드 별 출력',
      '공백과 홀수 개수의 별을 조합하여 정삼각형 피라미드를 만듭니다.'
    );
  }

  // 7. 학점, 성적 등급 판별
  if (/점수|학점|등급|성적|합격|불합격/.test(textCorpus)) {
    pushRec(
      '학점 판별 if-elif-else',
      'score = ${1:score}\nif score >= 90:\n    print("A")\nelif score >= 80:\n    print("B")\nelif score >= 70:\n    print("C")\nelse:\n    print("F")',
      '점수 구간별 등급 분기',
      '다중 조건문 if-elif-else를 통해 점수대별 학점을 출력합니다.'
    );
  }

  // 8. 개수 세기, 카운트
  if (/개수|카운트|count|조건|몇 개/.test(textCorpus)) {
    pushRec(
      '조건 만족 개수 카운트 (for & count)',
      'count = 0\nfor x in ${1:nums}:\n    if ${2:x > 0}:\n        count += 1\nprint(f"개수: {count}")',
      '반복문과 if 조건으로 개수 세기',
      '조건을 만족할 때마다 count 변수를 1씩 증가시킵니다.'
    );
  }

  // 9. 함수 만들기
  if (/함수|def|매개변수|return|반환/.test(textCorpus)) {
    pushRec(
      '함수 정의 및 반환 (def)',
      'def ${1:solution}(${2:n}):\n    ${3:# 풀이 코드 작성}\n    return ${4:result}',
      '파이썬 함수 정의 기본 템플릿',
      '매개변수를 받아 연산 후 결과를 return하는 함수를 정의합니다.'
    );
  }

  // 10. 랜덤 모듈
  if (/랜덤|random|난수|주사위|동전|가위바위보/.test(textCorpus)) {
    pushRec(
      'random.randint(a, b)',
      'import random\n\n${1:dice} = random.randint(${2:1}, ${3:6})\nprint(f"결과: {${1:dice}}")',
      '지정된 범위 안의 임의의 정수 추출',
      '주사위, 무작위 숫자 뽑기에 사용됩니다.'
    );
    pushRec(
      'random.choice(list)',
      'import random\n\n${1:pick} = random.choice(${2:[\'가위\', \'바위\', \'보\']})\nprint(f"선택: {${1:pick}}")',
      '리스트 항목 중 무작위 1개 선택',
      '가위바위보, 제비뽑기에 사용됩니다.'
    );
  }

  // 11. GUI 터틀 모드 맞춤 도형
  if (!isCLI) {
    if (/사각형|네모|square|직사각형/.test(textCorpus)) {
      pushRec(
        '사각형 그리기 (for 4회)',
        'for _ in range(4):\n    t.forward(${1:100})\n    t.right(90)',
        '터틀로 사각형 그리기',
        'for문과 직각(90도) 회전을 조합하여 사각형을 그립니다.'
      );
    }
    if (/삼각형|triangle/.test(textCorpus)) {
      pushRec(
        '정삼각형 그리기 (for 3회)',
        'for _ in range(3):\n    t.forward(${1:100})\n    t.left(120)',
        '터틀로 정삼각형 그리기',
        '120도 회전하여 정삼각형을 그립니다.'
      );
    }
    if (/원|circle/.test(textCorpus)) {
      pushRec(
        '원 그리기 (t.circle)',
        't.circle(${1:50})',
        '지정된 반지름으로 원 그리기',
        't.circle(반지름)으로 부드러운 원을 그립니다.'
      );
    }
    if (/별|star/.test(textCorpus)) {
      pushRec(
        '5각 별 그리기 (for 5회)',
        'for _ in range(5):\n    t.forward(${1:100})\n    t.right(144)',
        '터틀로 5각 별 그리기',
        '144도 회전하여 별 모양을 그립니다.'
      );
    }
    if (/색|color|fill|채우기/.test(textCorpus)) {
      pushRec(
        '도형 색상 채우기 (begin_fill ~ end_fill)',
        't.fillcolor("${1:cyan}")\nt.begin_fill()\nfor _ in range(4):\n    t.forward(${2:100})\n    t.right(90)\nt.end_fill()',
        '도형 내부 색상 채우기',
        'begin_fill()과 end_fill() 사이에 그린 도형 내부를 채웁니다.'
      );
    }
  }

  return suggestions;
}

export function registerPythonCompletion(monaco: any) {
  if (isRegistered || !monaco?.languages) return;
  isRegistered = true;

  // ==========================================
  // 1. Python CLI I/O & High-Frequency Snippets
  // ==========================================
  const CLI_IO_SNIPPETS = [
    {
      label: 'print',
      insertText: 'print(${1})',
      detail: 'print(값) -> 콘솔 표준 출력',
      doc: '콘솔 화면에 텍스트나 변수의 값을 출력합니다.\n\n예시: print("Hello, World!")\n예시: print("결과:", total)',
      sort: '0_01',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'print f-string',
      insertText: 'print(f"${1:결과: }{${2:variable}}")',
      detail: 'print(f"문자열 {변수}") -> f-string 포맷 출력',
      doc: '문자열 안에 중괄호 {}를 사용하여 변수나 수식의 값을 직관적으로 출력합니다.\n\n예시: print(f"합계는 {total}원입니다.")',
      sort: '0_02',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'print string',
      insertText: 'print("${1:Hello, World!}")',
      detail: 'print("문자열") -> 문자열 직접 출력',
      doc: '따옴표 안의 고정된 문자열을 화면에 출력합니다.\n\n예시: print("안녕하세요!")',
      sort: '0_03',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'print without newline (end="")',
      insertText: 'print(${1}, end="${2: }")',
      detail: 'print(..., end=" ") -> 줄바꿈 없이 출력',
      doc: '출력 후 줄바꿈(엔터) 대신 공백이나 특정 구분자를 이어 붙입니다.\n\n예시: for i in range(5): print(i, end=" ")',
      sort: '0_04',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'print with separator (sep=", ")',
      insertText: 'print(${1}, sep="${2:, }")',
      detail: 'print(..., sep=", ") -> 구분자 지정 출력',
      doc: '여러 개의 값을 출력할 때 각 값 사이에 들어갈 구분자를 지정합니다.\n\n예시: print("2026", "10", "24", sep="-")  # 2026-10-24',
      sort: '0_05',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'input',
      insertText: 'input("${1:입력하세요: }")',
      detail: 'input(안내문) -> 사용자 문자열 입력',
      doc: '키보드로 사용자 입력을 받아 문자열(str)로 반환합니다.\n\n예시: name = input("이름: ")',
      sort: '0_06',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'int(input())',
      insertText: 'int(input("${1:숫자를 입력하세요: }"))',
      detail: 'int(input()) -> 정수 1개 입력',
      doc: '사용자가 입력한 문자열을 정수(int) 숫자로 즉시 변환하여 변수에 저장합니다.\n\n예시: age = int(input("나이: "))',
      sort: '0_07',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'float(input())',
      insertText: 'float(input("${1:실수를 입력하세요: }"))',
      detail: 'float(input()) -> 실수 1개 입력',
      doc: '사용자가 입력한 문자열을 소수점이 있는 실수(float)로 변환합니다.\n\n예시: height = float(input("키: "))',
      sort: '0_08',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'map(int, input().split())',
      insertText: '${1:a}, ${2:b} = map(int, input().split())',
      detail: 'a, b = map(int, input().split()) -> 한 줄에 정수 여러 개 입력',
      doc: '공백으로 구분된 여러 개의 정수를 한 줄에서 각각의 변수로 나누어 입력받습니다.\n\n예시: a, b = map(int, input().split())',
      sort: '0_09',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'list(map(int, input().split()))',
      insertText: '${1:nums} = list(map(int, input().split()))',
      detail: 'nums = list(map(int, input().split())) -> 정수 리스트 한 줄 입력',
      doc: '공백으로 구분된 여러 개의 정수를 입력받아 하나의 파이썬 정수 리스트로 만듭니다.\n\n예시: scores = list(map(int, input().split()))',
      sort: '0_10',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'input().split()',
      insertText: '${1:words} = input().split()',
      detail: 'words = input().split() -> 공백 기준 문자열 분리 리스트',
      doc: '입력받은 한 줄을 띄어쓰기(공백) 단위로 잘라 문자열 리스트로 반환합니다.\n\n예시: first, last = input().split()',
      sort: '0_11',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'multiple lines input (N개 줄 정수 입력)',
      insertText: '${1:nums} = [int(input()) for _ in range(${2:n})]',
      detail: '[int(input()) for _ in range(N)] -> N줄 연속 정수 입력',
      doc: 'N줄에 걸쳐 한 줄씩 주어지는 정수를 리스트 컴프리헨션으로 모두 모아 리스트로 만듭니다.',
      sort: '0_12',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
  ];

  // ==========================================
  // 2. Python Built-in Functions & Types
  // ==========================================
  const PYTHON_BUILTINS = [
    {
      label: 'range',
      insertText: 'range(${1:10})',
      detail: '(stop) 또는 (start, stop, step)',
      doc: '연속된 숫자 시퀀스를 생성합니다. for 문과 함께 가장 많이 사용됩니다.\n\n예시: range(5)  # 0, 1, 2, 3, 4\n예시: range(1, 11)  # 1부터 10까지\n예시: range(1, 10, 2)  # 1, 3, 5, 7, 9',
      sort: '0_20',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'range(start, stop)',
      insertText: 'range(${1:1}, ${2:11})',
      detail: 'range(start, stop) -> start부터 stop-1까지',
      doc: '시작값부터 종료값 바로 전까지 1씩 증가하는 숫자 시퀀스를 생성합니다.',
      sort: '0_21',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'range(start, stop, step)',
      insertText: 'range(${1:1}, ${2:11}, ${3:2})',
      detail: 'range(start, stop, step) -> step만큼 건너뛰며 생성',
      doc: 'start부터 stop 이전까지 step 간격으로 숫자를 생성합니다.',
      sort: '0_22',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'len',
      insertText: 'len(${1:item})',
      detail: '(obj) -> 원소 개수(길이)',
      doc: '문자열, 리스트, 튜플 등의 길이(원소 개수)를 반환합니다.\n\n예시: len("Python")  # 6\n예시: len([10, 20, 30])  # 3',
      sort: '0_23',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'int',
      insertText: 'int(${1:x})',
      detail: '(x) -> 정수 변환',
      doc: '문자열이나 실수를 정수(int)로 변환합니다.\n\n예시: int("123")  # 123\n예시: int(3.9)  # 3',
      sort: '0_24',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'str',
      insertText: 'str(${1:x})',
      detail: '(x) -> 문자열 변환',
      doc: '숫자나 객체를 문자열(str)로 변환합니다.\n\n예시: s = str(123)  # "123"',
      sort: '0_25',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'float',
      insertText: 'float(${1:x})',
      detail: '(x) -> 실수 변환',
      doc: '문자열이나 정수를 소수점이 있는 실수(float)로 변환합니다.\n\n예시: float("3.14")  # 3.14',
      sort: '0_26',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'list',
      insertText: 'list(${1})',
      detail: '(iterable) -> list 생성',
      doc: '새로운 리스트를 생성하거나 순회 가능한 객체를 리스트로 변환합니다.\n\n예시: nums = list(range(5))  # [0, 1, 2, 3, 4]',
      sort: '0_27',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'dict',
      insertText: 'dict(${1})',
      detail: '() -> 딕셔너리 생성',
      doc: '키-값(Key-Value) 쌍을 저장하는 딕셔너리를 생성합니다.\n\n예시: scores = {"수학": 90, "영어": 85}',
      sort: '0_28',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'set',
      insertText: 'set(${1})',
      detail: '(iterable) -> 집합(중복 제거)',
      doc: '중복이 없는 고유한 요소들의 집합(set)을 생성합니다.\n\n예시: unique = set([1, 2, 2, 3])  # {1, 2, 3}',
      sort: '0_29',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'tuple',
      insertText: 'tuple(${1})',
      detail: '(iterable) -> 튜플(불변 리스트)',
      doc: '요소를 수정할 수 없는 불변 튜플을 생성합니다.',
      sort: '0_30',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'sum',
      insertText: 'sum(${1:numbers})',
      detail: '(iterable) -> 합계 계산',
      doc: '숫자 리스트나 튜플의 모든 요소의 합계를 계산합니다.\n\n예시: total = sum([10, 20, 30])  # 60\n예시: sum(range(1, 11))  # 55',
      sort: '0_31',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'min',
      insertText: 'min(${1})',
      detail: '(*args 또는 iterable) -> 최솟값',
      doc: '주어진 값이나 리스트에서 가장 작은 값을 찾아 반환합니다.\n\n예시: min(3, 7, 2, 9)  # 2',
      sort: '0_32',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'max',
      insertText: 'max(${1})',
      detail: '(*args 또는 iterable) -> 최댓값',
      doc: '주어진 값이나 리스트에서 가장 큰 값을 찾아 반환합니다.\n\n예시: max(3, 7, 2, 9)  # 9',
      sort: '0_33',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'abs',
      insertText: 'abs(${1:x})',
      detail: '(x) -> 절댓값',
      doc: '숫자의 부호를 없앤 양수 절댓값을 반환합니다.\n\n예시: abs(-15)  # 15',
      sort: '0_34',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'round',
      insertText: 'round(${1:x}, ${2:2})',
      detail: '(x, ndigits=0) -> 반올림',
      doc: '실수를 지정한 소수점 자리수로 반올림합니다.\n\n예시: round(3.141592, 2)  # 3.14',
      sort: '0_35',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'type',
      insertText: 'type(${1:x})',
      detail: '(obj) -> 자료형 반환',
      doc: '변수나 값의 자료형(타입)을 확인합니다.\n\n예시: print(type(10))  # <class \'int\'>',
      sort: '0_36',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'isinstance',
      insertText: 'isinstance(${1:obj}, ${2:int})',
      detail: '(obj, class_or_tuple) -> 타입 확인 (bool)',
      doc: '객체가 지정한 클래스(타입)의 인스턴스인지 참/거짓으로 검사합니다.',
      sort: '0_37',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'enumerate',
      insertText: 'enumerate(${1:iterable})',
      detail: '(iterable, start=0) -> (인덱스, 요소)',
      doc: '리스트를 순회할 때 번호(인덱스)와 요소를 동시에 튜플로 꺼내옵니다.\n\n예시: for idx, val in enumerate(["A", "B"]): ...',
      sort: '0_38',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'zip',
      insertText: 'zip(${1:list1}, ${2:list2})',
      detail: '(*iterables) -> 튜플 묶음',
      doc: '여러 개의 리스트를 같은 인덱스끼리 짝지어 순회합니다.\n\n예시: for name, score in zip(names, scores): ...',
      sort: '0_39',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'sorted',
      insertText: 'sorted(${1:iterable})',
      detail: '(iterable, reverse=False) -> 정렬된 새 리스트',
      doc: '기존 리스트를 건드리지 않고 오름차순으로 정렬된 새로운 리스트를 반환합니다.\n\n예시: sorted([5, 2, 8, 1])  # [1, 2, 5, 8]',
      sort: '0_40',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'reversed',
      insertText: 'reversed(${1:sequence})',
      detail: '(sequence) -> 역순 순회 객체',
      doc: '시퀀스를 거꾸로 역순으로 순회할 수 있는 이터레이터를 반환합니다.\n\n예시: for x in reversed(range(5)): ...',
      sort: '0_41',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'bool',
      insertText: 'bool(${1:x})',
      detail: '(x) -> True/False 변환',
      doc: '값을 참(True) 또는 거짓(False) 불리언으로 변환합니다.\n0, 빈 문자열, 빈 리스트는 False가 됩니다.',
      sort: '0_42',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'all',
      insertText: 'all(${1:iterable})',
      detail: '(iterable) -> 모든 요소가 참인지 검사',
      doc: '리스트 안의 모든 요소가 참(True)이면 True, 하나라도 거짓이면 False를 반환합니다.',
      sort: '0_43',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'any',
      insertText: 'any(${1:iterable})',
      detail: '(iterable) -> 하나라도 참인지 검사',
      doc: '리스트 안의 요소 중 하나라도 참(True)이면 True를 반환합니다.',
      sort: '0_44',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'chr',
      insertText: 'chr(${1:65})',
      detail: '(i: int) -> 아스키 코드 문자로 변환',
      doc: '정수 아스키/유니코드 번호에 해당하는 문자를 반환합니다.\n\n예시: chr(65)  # "A"',
      sort: '0_45',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'ord',
      insertText: 'ord("${1:A}")',
      detail: '(c: str) -> 문자의 아스키 코드 정수값',
      doc: '한 글자 문자의 아스키/유니코드 정수값을 반환합니다.\n\n예시: ord("A")  # 65',
      sort: '0_46',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'divmod',
      insertText: 'divmod(${1:10}, ${2:3})',
      detail: '(a, b) -> (몫, 나머지) 튜플',
      doc: 'a를 b로 나눈 몫과 나머지를 튜플로 한 번에 반환합니다.\n\n예시: q, r = divmod(10, 3)  # q=3, r=1',
      sort: '0_47',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'pow',
      insertText: 'pow(${1:base}, ${2:exp})',
      detail: '(base, exp) -> 거듭제곱',
      doc: 'base의 exp 거듭제곱을 계산합니다 (base ** exp와 동일).\n\n예시: pow(2, 3)  # 8',
      sort: '0_48',
      kind: monaco.languages.CompletionItemKind.Function,
    },
  ];

  // ==========================================
  // 3. Python Syntax & Control Flow Snippets
  // ==========================================
  const PYTHON_SNIPPETS = [
    {
      label: 'for in range',
      insertText: 'for ${1:i} in range(${2:10}):\n    ${0}',
      detail: 'for i in range(N): 0부터 N-1까지 반복',
      doc: '0부터 N-1까지 1씩 증가하며 블록을 반복 실행합니다.',
      sort: '1_01',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'for in list',
      insertText: 'for ${1:item} in ${2:items}:\n    ${0}',
      detail: 'for item in items: 리스트 원소 순회',
      doc: '리스트나 시퀀스의 각 원소를 차례대로 꺼내어 반복 실행합니다.',
      sort: '1_02',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'for with enumerate (인덱스와 함께 순회)',
      insertText: 'for ${1:idx}, ${2:val} in enumerate(${3:items}):\n    ${0}',
      detail: 'for idx, val in enumerate(items): 인덱스와 요소 동시 순회',
      doc: '리스트의 순번(인덱스)과 값을 함께 가져와 반복 실행합니다.',
      sort: '1_03',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'for in dict (키와 값 순회)',
      insertText: 'for ${1:key}, ${2:value} in ${3:my_dict}.items():\n    ${0}',
      detail: 'for key, value in dict.items(): 딕셔너리 순회',
      doc: '딕셔너리의 키와 값을 한 쌍씩 순서대로 꺼내옵니다.',
      sort: '1_04',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'while loop',
      insertText: 'while ${1:count < 10}:\n    ${0}',
      detail: 'while 조건식: 조건 반복문',
      doc: '조건식이 참(True)인 동안 계속해서 블록을 반복 실행합니다.',
      sort: '1_05',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'while True (무한 루프와 탈출)',
      insertText: 'while True:\n    ${1:# 코드 작성}\n    if ${2:condition}:\n        break\n${0}',
      detail: 'while True: 무한 반복문과 break 탈출',
      doc: '무한히 반복하다가 특정 조건이 되었을 때 break로 탈출하는 패턴입니다.',
      sort: '1_06',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'if statement',
      insertText: 'if ${1:condition}:\n    ${0}',
      detail: 'if 조건식: 조건 분기문',
      doc: '조건식이 참(True)일 때 실행되는 분기문입니다.',
      sort: '1_07',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'if else',
      insertText: 'if ${1:condition}:\n    ${2:pass}\nelse:\n    ${0}',
      detail: 'if - else 양자택일 조건문',
      doc: '조건식이 참일 때와 거짓일 때 각각 다른 코드를 실행합니다.',
      sort: '1_08',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'if elif else',
      insertText: 'if ${1:condition1}:\n    ${2:pass}\nelif ${3:condition2}:\n    ${4:pass}\nelse:\n    ${0}',
      detail: 'if - elif - else 다중 조건 분기',
      doc: '여러 개의 조건을 순서대로 검사하여 해당하는 블록을 실행합니다.',
      sort: '1_09',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'def function',
      insertText: 'def ${1:func_name}(${2:params}):\n    ${0}',
      detail: 'def 함수명(매개변수): 함수 정의',
      doc: '재사용 가능한 사용자 정의 함수를 선언합니다.',
      sort: '1_10',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'def function with return',
      insertText: 'def ${1:calculate}(${2:a}, ${3:b}):\n    result = ${4:a + b}\n    return result\n${0}',
      detail: 'def 함수명(...) -> return 반환값',
      doc: '계산 결과를 return 키워드로 호출한 곳에 돌려주는 함수 템플릿입니다.',
      sort: '1_11',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'list comprehension (리스트 컴프리헨션)',
      insertText: '[${1:x} for ${1:x} in ${2:range(10)}]',
      detail: '[x for x in iterable] -> 한 줄 리스트 생성',
      doc: '반복문과 연산을 한 줄로 결합하여 새로운 리스트를 빠르게 생성합니다.\n\n예시: squares = [x * x for x in range(1, 6)]',
      sort: '1_12',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'list comprehension with if (조건부 리스트 생성)',
      insertText: '[${1:x} for ${1:x} in ${2:items} if ${3:x % 2 == 0}]',
      detail: '[x for x in items if 조건] -> 필터링 리스트 생성',
      doc: '조건을 만족하는 요소만 골라내어 새로운 리스트를 만듭니다.\n\n예시: evens = [x for x in range(10) if x % 2 == 0]',
      sort: '1_13',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'swap variables (두 변수 값 맞바꾸기)',
      insertText: '${1:a}, ${2:b} = ${2:b}, ${1:a}',
      detail: 'a, b = b, a -> 임시 변수 없이 두 변수 교환',
      doc: '임시 변수(temp) 없이 두 변수의 값을 서로 교환합니다.',
      sort: '1_14',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'gugudan snippet (구구단 출력)',
      insertText: 'for dan in range(2, 10):\n    print(f"[{dan}단]")\n    for i in range(1, 10):\n        print(f"{dan} x {i} = {dan * i}")\n    print()\n${0}',
      detail: '2단부터 9단까지 구구단 전체 출력 템플릿',
      doc: '이중 for 루프를 사용하여 구구단을 깔끔하게 출력하는 대표적인 알고리즘 스니펫입니다.',
      sort: '1_15',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'sum 1 to N snippet (1부터 N까지 합산)',
      insertText: '${1:n} = int(input("N을 입력하세요: "))\ntotal = sum(range(1, ${1:n} + 1))\nprint(f"1부터 {${1:n}}까지의 합: {total}")\n${0}',
      detail: '1부터 N까지의 자연수 합계 구하기',
      doc: '사용자로부터 N을 입력받아 1부터 N까지의 합을 계산하고 출력합니다.',
      sort: '1_16',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'try except (예외 처리)',
      insertText: 'try:\n    ${1:pass}\nexcept Exception as e:\n    print(f"오류 발생: {e}")\n${0}',
      detail: 'try - except 예외 처리문',
      doc: '코드 실행 도중 발생할 수 있는 오류를 안전하게 처리합니다.',
      sort: '1_17',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
  ];

  // ==========================================
  // 4. String Methods (문자열 메서드)
  // ==========================================
  const STRING_METHODS = [
    {
      label: 'split',
      insertText: 'split(${1})',
      detail: '(sep=None) -> 문자열 분리 리스트',
      doc: '구분자를 기준으로 문자열을 잘라 리스트로 반환합니다. 매개변수가 없으면 공백을 기준으로 나눕니다.\n\n예시: "apple,banana".split(",")  # ["apple", "banana"]',
      sort: '2_01',
    },
    {
      label: 'strip',
      insertText: 'strip()',
      detail: '() -> 양쪽 공백/개행 제거',
      doc: '문자열의 양쪽 끝에 있는 공백과 줄바꿈 문자(\\n)를 모두 제거합니다.\n\n예시: "  hello \\n".strip()  # "hello"',
      sort: '2_02',
    },
    {
      label: 'replace',
      insertText: 'replace("${1:old}", "${2:new}")',
      detail: '(old, new) -> 문자열 치환',
      doc: '문자열 내의 특정 문자열을 찾아 다른 문자열로 바꿉니다.\n\n예시: "Hello World".replace("World", "Python")',
      sort: '2_03',
    },
    {
      label: 'join',
      insertText: 'join(${1:list})',
      detail: '(iterable) -> 구분자로 리스트 결합',
      doc: '리스트의 모든 문자열 요소들을 현재 문자열을 구분자로 사용하여 하나로 합칩니다.\n\n예시: ", ".join(["사과", "바나나"])  # "사과, 바나나"',
      sort: '2_04',
    },
    {
      label: 'upper',
      insertText: 'upper()',
      detail: '() -> 대문자로 변환',
      doc: '문자열의 모든 알파벳을 대문자로 변환합니다.\n\n예시: "hello".upper()  # "HELLO"',
      sort: '2_05',
    },
    {
      label: 'lower',
      insertText: 'lower()',
      detail: '() -> 소문자로 변환',
      doc: '문자열의 모든 알파벳을 소문자로 변환합니다.\n\n예시: "HELLO".lower()  # "hello"',
      sort: '2_06',
    },
    {
      label: 'count',
      insertText: 'count("${1:sub}")',
      detail: '(sub) -> 특정 문자 개수 세기',
      doc: '문자열 안에서 특정 글자나 단어가 몇 번 등장하는지 개수를 셉니다.\n\n예시: "banana".count("a")  # 3',
      sort: '2_07',
    },
    {
      label: 'find',
      insertText: 'find("${1:sub}")',
      detail: '(sub) -> 인덱스 검색 (없으면 -1)',
      doc: '지정한 부분 문자열이 처음 나타나는 위치(인덱스)를 반환합니다. 찾지 못하면 -1을 반환합니다.',
      sort: '2_08',
    },
    {
      label: 'startswith',
      insertText: 'startswith("${1:prefix}")',
      detail: '(prefix) -> 특정 문자로 시작하는지 (bool)',
      doc: '문자열이 지정한 문자로 시작하면 True, 아니면 False를 반환합니다.',
      sort: '2_09',
    },
    {
      label: 'endswith',
      insertText: 'endswith("${1:suffix}")',
      detail: '(suffix) -> 특정 문자로 끝나는지 (bool)',
      doc: '문자열이 지정한 문자로 끝나면 True, 아니면 False를 반환합니다.',
      sort: '2_10',
    },
    {
      label: 'isdigit',
      insertText: 'isdigit()',
      detail: '() -> 숫자로만 구성되어 있는지 (bool)',
      doc: '문자열의 모든 글자가 0~9 숫자로만 이루어져 있는지 확인합니다.',
      sort: '2_11',
    },
    {
      label: 'isalpha',
      insertText: 'isalpha()',
      detail: '() -> 알파벳/문자로만 구성되어 있는지 (bool)',
      doc: '문자열의 모든 글자가 알파벳이나 한글 문자로만 이루어져 있는지 확인합니다.',
      sort: '2_12',
    },
    {
      label: 'zfill',
      insertText: 'zfill(${1:width})',
      detail: '(width) -> 자릿수만큼 앞에 0 채우기',
      doc: '지정한 자릿수(width)가 되도록 문자열 앞을 "0"으로 채웁니다.\n\n예시: "7".zfill(3)  # "007"',
      sort: '2_13',
    },
  ];

  // ==========================================
  // 5. List Methods (리스트 메서드)
  // ==========================================
  const LIST_METHODS = [
    {
      label: 'append',
      insertText: 'append(${1:item})',
      detail: '(x) -> 리스트 끝에 원소 추가',
      doc: '리스트의 맨 뒤에 새로운 원소를 하나 추가합니다.\n\n예시: numbers.append(100)',
      sort: '2_20',
    },
    {
      label: 'pop',
      insertText: 'pop(${1})',
      detail: '(index=-1) -> 원소 꺼내기 및 삭제',
      doc: '리스트의 마지막(또는 지정한 인덱스) 요소를 꺼내면서 리스트에서 제거합니다.\n\n예시: last = stack.pop()',
      sort: '2_21',
    },
    {
      label: 'insert',
      insertText: 'insert(${1:index}, ${2:item})',
      detail: '(index, x) -> 특정 위치에 원소 삽입',
      doc: '지정한 인덱스 위치에 새로운 요소를 끼워넣습니다.\n\n예시: items.insert(0, "첫번째")',
      sort: '2_22',
    },
    {
      label: 'remove',
      insertText: 'remove(${1:value})',
      detail: '(x) -> 특정 값의 첫 번째 원소 삭제',
      doc: '리스트에서 지정한 값과 일치하는 첫 번째 요소를 찾아 제거합니다.',
      sort: '2_23',
    },
    {
      label: 'sort',
      insertText: 'sort()',
      detail: '(reverse=False) -> 원본 리스트 제자리 정렬',
      doc: '리스트 자체를 오름차순으로 정렬합니다. sort(reverse=True)는 내림차순 정렬입니다.',
      sort: '2_24',
    },
    {
      label: 'reverse',
      insertText: 'reverse()',
      detail: '() -> 원본 리스트 순서 뒤집기',
      doc: '리스트의 요소 순서를 거꾸로 제자리에서 뒤집습니다.',
      sort: '2_25',
    },
    {
      label: 'count',
      insertText: 'count(${1:value})',
      detail: '(x) -> 특정 원소의 개수',
      doc: '리스트에 지정한 값이 몇 개 들어있는지 셉니다.\n\n예시: [1, 2, 2, 3].count(2)  # 2',
      sort: '2_26',
    },
    {
      label: 'index',
      insertText: 'index(${1:value})',
      detail: '(x) -> 특정 원소의 인덱스 번호',
      doc: '지정한 값이 처음으로 나타나는 위치(인덱스)를 반환합니다.',
      sort: '2_27',
    },
    {
      label: 'extend',
      insertText: 'extend(${1:iterable})',
      detail: '(iterable) -> 다른 리스트를 이어붙이기',
      doc: '다른 리스트나 순회 가능한 객체의 모든 요소를 현재 리스트 뒤에 추가합니다.',
      sort: '2_28',
    },
    {
      label: 'clear',
      insertText: 'clear()',
      detail: '() -> 리스트 비우기',
      doc: '리스트의 모든 요소를 지워 빈 리스트([])로 만듭니다.',
      sort: '2_29',
    },
  ];

  // ==========================================
  // 6. Dictionary Methods (딕셔너리 메서드)
  // ==========================================
  const DICT_METHODS = [
    {
      label: 'keys',
      insertText: 'keys()',
      detail: '() -> 모든 키(Key) 반환',
      doc: '딕셔너리에 저장된 모든 키를 모아 딕셔너리 뷰 객체로 반환합니다.\n\n예시: for k in student.keys(): ...',
      sort: '2_30',
    },
    {
      label: 'values',
      insertText: 'values()',
      detail: '() -> 모든 값(Value) 반환',
      doc: '딕셔너리에 저장된 모든 값을 반환합니다.\n\n예시: total = sum(scores.values())',
      sort: '2_31',
    },
    {
      label: 'items',
      insertText: 'items()',
      detail: '() -> (키, 값) 쌍 반환',
      doc: '딕셔너리의 키와 값을 (key, value) 튜플 쌍으로 묶어 반환합니다.\n\n예시: for k, v in scores.items(): ...',
      sort: '2_32',
    },
    {
      label: 'get',
      insertText: 'get(${1:key}, ${2:default})',
      detail: '(key, default=None) -> 안전한 값 조회',
      doc: '키가 딕셔너리에 있으면 해당 값을, 없으면 오류(KeyError) 대신 기본값(default)을 반환합니다.',
      sort: '2_33',
    },
    {
      label: 'update',
      insertText: 'update(${1:other_dict})',
      detail: '(other) -> 다른 딕셔너리로 갱신',
      doc: '다른 딕셔너리의 키-값 쌍을 현재 딕셔너리에 병합하거나 덮어씁니다.',
      sort: '2_34',
    },
    {
      label: 'pop',
      insertText: 'pop(${1:key})',
      detail: '(key) -> 키 삭제 및 값 반환',
      doc: '지정한 키를 딕셔너리에서 제거하고 그 키에 대응하는 값을 반환합니다.',
      sort: '2_35',
    },
  ];

  // ==========================================
  // 7. Standard Libraries (random, math)
  // ==========================================
  const STDLIB_SUGGESTIONS = [
    {
      label: 'import random',
      insertText: 'import random\n\n${0}',
      detail: 'import random (난수 생성 모듈)',
      doc: '임의의 난수 생성 및 리스트 셔플/선택 기능을 제공하는 파이썬 표준 라이브러리입니다.',
      sort: '2_50',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'random.randint',
      insertText: 'random.randint(${1:1}, ${2:10})',
      detail: '(a, b) -> a부터 b 사이의 정수 난수 (양끝 포함)',
      doc: 'a 이상 b 이하의 임의의 정수를 무작위로 생성합니다.\n\n예시: dice = random.randint(1, 6)',
      sort: '2_51',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'random.choice',
      insertText: 'random.choice(${1:items})',
      detail: '(seq) -> 리스트에서 무작위 1개 선택',
      doc: '리스트나 문자열에서 임의의 원소 하나를 무작위로 골라 반환합니다.\n\n예시: color = random.choice(["red", "blue", "green"])',
      sort: '2_52',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'random.random',
      insertText: 'random.random()',
      detail: '() -> 0.0 이상 1.0 미만의 실수 난수',
      doc: '0.0 이상 1.0 미만의 임의의 부동소수점 실수를 반환합니다.',
      sort: '2_53',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'random.shuffle',
      insertText: 'random.shuffle(${1:my_list})',
      detail: '(list) -> 리스트 원소 순서 무작위 섞기',
      doc: '주어진 리스트의 원소 순서를 제자리에서 무작위로 섞습니다.',
      sort: '2_54',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'random.sample',
      insertText: 'random.sample(${1:items}, ${2:k})',
      detail: '(population, k) -> 중복 없이 k개 무작위 표본 추출',
      doc: '모집단에서 중복 없이 k개의 요소를 무작위로 추출하여 새 리스트로 반환합니다.\n\n예시: lotto = random.sample(range(1, 46), 6)',
      sort: '2_55',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'import math',
      insertText: 'import math\n\n${0}',
      detail: 'import math (수학 계산 모듈)',
      doc: '삼각함수, 제곱근, 원주율(pi) 등 수학 함수를 제공하는 모듈입니다.',
      sort: '2_60',
      kind: monaco.languages.CompletionItemKind.Snippet,
    },
    {
      label: 'math.sqrt',
      insertText: 'math.sqrt(${1:x})',
      detail: '(x) -> 제곱근(루트) 계산',
      doc: '숫자의 제곱근(√x)을 계산하여 실수로 반환합니다.\n\n예시: math.sqrt(16)  # 4.0',
      sort: '2_61',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'math.pi',
      insertText: 'math.pi',
      detail: '원주율 상수 (3.141592...)',
      doc: '원주율 π 값(약 3.141592653589793)입니다.',
      sort: '2_62',
      kind: monaco.languages.CompletionItemKind.Value,
    },
    {
      label: 'math.gcd',
      insertText: 'math.gcd(${1:a}, ${2:b})',
      detail: '(a, b) -> 최대공약수',
      doc: '두 정수의 최대공약수를 계산합니다.',
      sort: '2_63',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'math.factorial',
      insertText: 'math.factorial(${1:n})',
      detail: '(n) -> 팩토리얼 n!',
      doc: 'n의 팩토리얼(n! = 1 * 2 * ... * n)을 반환합니다.',
      sort: '2_64',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'math.floor',
      insertText: 'math.floor(${1:x})',
      detail: '(x) -> 내림 정수',
      doc: '실수에서 소수점을 버리고 작거나 같은 가장 큰 정수를 반환합니다.',
      sort: '2_65',
      kind: monaco.languages.CompletionItemKind.Function,
    },
    {
      label: 'math.ceil',
      insertText: 'math.ceil(${1:x})',
      detail: '(x) -> 올림 정수',
      doc: '실수를 올림하여 크거나 같은 가장 작은 정수를 반환합니다.',
      sort: '2_66',
      kind: monaco.languages.CompletionItemKind.Function,
    },
  ];

  // ==========================================
  // 8. Turtle Graphics API definitions
  // ==========================================
  const TURTLE_METHODS = [
    {
      label: 'forward',
      insertText: 'forward(${1:100})',
      detail: '(distance) -> 앞으로 이동',
      doc: '거북이를 현재 방향으로 지정한 픽셀만큼 앞으로 이동시킵니다.\n\n예시: t.forward(100)',
      sort: '3_01',
    },
    {
      label: 'fd',
      insertText: 'fd(${1:100})',
      detail: '(distance) -> forward의 축약형',
      doc: 'forward()와 동일하게 앞으로 이동합니다.',
      sort: '3_02',
    },
    {
      label: 'backward',
      insertText: 'backward(${1:100})',
      detail: '(distance) -> 뒤로 이동',
      doc: '거북이를 뒤로 이동시킵니다.',
      sort: '3_03',
    },
    {
      label: 'bk',
      insertText: 'bk(${1:100})',
      detail: '(distance) -> backward 축약형',
      doc: 'backward()와 동일하게 뒤로 이동합니다.',
      sort: '3_04',
    },
    {
      label: 'right',
      insertText: 'right(${1:90})',
      detail: '(angle) -> 오른쪽(시계방향) 회전',
      doc: '거북이의 머리를 오른쪽으로 지정한 각도만큼 회전합니다.\n\n예시: t.right(90)',
      sort: '3_05',
    },
    {
      label: 'rt',
      insertText: 'rt(${1:90})',
      detail: '(angle) -> right 축약형',
      doc: 'right()와 동일하게 오른쪽으로 회전합니다.',
      sort: '3_06',
    },
    {
      label: 'left',
      insertText: 'left(${1:90})',
      detail: '(angle) -> 왼쪽(반시계방향) 회전',
      doc: '거북이의 머리를 왼쪽으로 지정한 각도만큼 회전합니다.\n\n예시: t.left(90)',
      sort: '3_07',
    },
    {
      label: 'lt',
      insertText: 'lt(${1:90})',
      detail: '(angle) -> left 축약형',
      doc: 'left()와 동일하게 왼쪽으로 회전합니다.',
      sort: '3_08',
    },
    {
      label: 'circle',
      insertText: 'circle(${1:50})',
      detail: '(radius, extent=None) -> 원 그리기',
      doc: '지정한 반지름 크기의 원을 그립니다.\n\n예시: t.circle(50)',
      sort: '3_09',
    },
    {
      label: 'penup',
      insertText: 'penup()',
      detail: '() -> 펜 올리기 (선 안 그림)',
      doc: '펜을 올려 이동할 때 선이 그려지지 않게 합니다.',
      sort: '3_10',
    },
    {
      label: 'up',
      insertText: 'up()',
      detail: '() -> penup 축약형',
      doc: 'penup()과 동일합니다.',
      sort: '3_11',
    },
    {
      label: 'pendown',
      insertText: 'pendown()',
      detail: '() -> 펜 내리기 (선 그림)',
      doc: '펜을 내려 이동할 때 선이 그려지도록 합니다.',
      sort: '3_12',
    },
    {
      label: 'down',
      insertText: 'down()',
      detail: '() -> pendown 축약형',
      doc: 'pendown()과 동일합니다.',
      sort: '3_13',
    },
    {
      label: 'color',
      insertText: 'color("${1:blue}")',
      detail: '(pencolor, fillcolor=None) -> 색상 설정',
      doc: '펜 선 색상 또는 선과 채우기 색상을 설정합니다.\n\n예시: t.color("red")\n예시: t.color("red", "yellow")',
      sort: '3_14',
    },
    {
      label: 'pencolor',
      insertText: 'pencolor("${1:black}")',
      detail: '(color) -> 펜 선 색상만 설정',
      doc: '거북이가 그리는 선의 색상을 설정합니다.',
      sort: '3_15',
    },
    {
      label: 'fillcolor',
      insertText: 'fillcolor("${1:yellow}")',
      detail: '(color) -> 채우기 색상 설정',
      doc: '도형 내부를 채울 색상을 설정합니다.',
      sort: '3_16',
    },
    {
      label: 'begin_fill',
      insertText: 'begin_fill()',
      detail: '() -> 도형 색 채우기 시작',
      doc: '도형을 채우기 전에 호출합니다. 도형을 그린 후 end_fill()을 호출하면 색이 채워집니다.',
      sort: '3_17',
    },
    {
      label: 'end_fill',
      insertText: 'end_fill()',
      detail: '() -> 도형 색 채우기 완료',
      doc: 'begin_fill() 이후 그린 닫힌 도형의 내부를 fillcolor로 채웁니다.',
      sort: '3_18',
    },
    {
      label: 'pensize',
      insertText: 'pensize(${1:3})',
      detail: '(width) -> 선 굵기 설정',
      doc: '그려지는 선의 두께(픽셀)를 설정합니다.',
      sort: '3_19',
    },
    {
      label: 'width',
      insertText: 'width(${1:3})',
      detail: '(width) -> pensize 축약형',
      doc: 'pensize()와 동일합니다.',
      sort: '3_20',
    },
    {
      label: 'goto',
      insertText: 'goto(${1:0}, ${2:0})',
      detail: '(x, y) -> 특정 좌표로 이동',
      doc: '거북이를 절대 좌표 (x, y) 위치로 이동시킵니다.',
      sort: '3_21',
    },
    {
      label: 'speed',
      insertText: 'speed(${1:0})',
      detail: '(speed: 0~10) -> 거북이 이동 속도',
      doc: '거북이 속도를 설정합니다. 0: 가장 빠름(애니메이션 생략), 1: 가장 느림, 10: 빠름',
      sort: '3_22',
    },
    {
      label: 'bgcolor',
      insertText: 'bgcolor("${1:white}")',
      detail: '(color) -> 캔버스 배경색 설정',
      doc: '전체 캔버스 화면의 배경 색상을 설정합니다.',
      sort: '3_23',
    },
    {
      label: 'hideturtle',
      insertText: 'hideturtle()',
      detail: '() -> 거북이 아이콘 숨기기',
      doc: '화면에서 거북이 커서를 보이지 않게 숨깁니다.',
      sort: '3_24',
    },
    {
      label: 'showturtle',
      insertText: 'showturtle()',
      detail: '() -> 거북이 아이콘 보이기',
      doc: '숨겨진 거북이 커서를 다시 보이게 합니다.',
      sort: '3_25',
    },
    {
      label: 'home',
      insertText: 'home()',
      detail: '() -> 원점(0, 0) 복귀',
      doc: '거북이를 화면 정중앙 원점 (0, 0)으로 이동시키고 머리를 동쪽으로 맞춥니다.',
      sort: '3_26',
    },
    {
      label: 'clear',
      insertText: 'clear()',
      detail: '() -> 화면 그림 지우기',
      doc: '거북이 위치는 그대로 두고 화면에 그려진 그림만 지웁니다.',
      sort: '3_27',
    },
    {
      label: 'reset',
      insertText: 'reset()',
      detail: '() -> 캔버스 전체 초기화',
      doc: '화면의 그림을 지우고 거북이 상태를 원점으로 완전히 초기화합니다.',
      sort: '3_28',
    },
    {
      label: 'write',
      insertText: 'write("${1:텍스트}", font=("${2:Arial}", ${3:14}, "${4:normal}"))',
      detail: '(text, font) -> 캔버스에 글자 쓰기',
      doc: '현재 거북이 위치에 글자를 출력합니다.',
      sort: '3_29',
    },
  ];

  // ==========================================
  // 9. Color Name Suggestions
  // ==========================================
  const COLOR_SUGGESTIONS = [
    { label: 'red', hex: '#ff0000', sort: '4_01' },
    { label: 'blue', hex: '#0000ff', sort: '4_02' },
    { label: 'green', hex: '#008000', sort: '4_03' },
    { label: 'yellow', hex: '#ffff00', sort: '4_04' },
    { label: 'orange', hex: '#ffa500', sort: '4_05' },
    { label: 'purple', hex: '#800080', sort: '4_06' },
    { label: 'pink', hex: '#ffc0cb', sort: '4_07' },
    { label: 'cyan', hex: '#00ffff', sort: '4_08' },
    { label: 'magenta', hex: '#ff00ff', sort: '4_09' },
    { label: 'lime', hex: '#00ff00', sort: '4_10' },
    { label: 'gold', hex: '#ffd700', sort: '4_11' },
    { label: 'white', hex: '#ffffff', sort: '4_12' },
    { label: 'black', hex: '#000000', sort: '4_13' },
    { label: 'gray', hex: '#808080', sort: '4_14' },
    { label: 'brown', hex: '#a52a2a', sort: '4_15' },
    { label: 'skyblue', hex: '#87ceeb', sort: '4_16' },
    { label: 'navy', hex: '#000080', sort: '4_17' },
    { label: 'violet', hex: '#ee82ee', sort: '4_18' },
    { label: 'coral', hex: '#ff7f50', sort: '4_19' },
    { label: 'hotpink', hex: '#ff69b4', sort: '4_20' },
    { label: 'crimson', hex: '#dc143c', sort: '4_21' },
  ];

  // Register the completion provider for Python in Monaco
  monaco.languages.registerCompletionItemProvider('python', {
    triggerCharacters: ['.', '"', "'", '(', ' ', ':', '='],
    provideCompletionItems: (model: any, position: any) => {
      const textUntilPosition = model.getValueInRange({
        startLineNumber: position.lineNumber,
        startColumn: 1,
        endLineNumber: position.lineNumber,
        endColumn: position.column,
      });

      const wordInfo = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: wordInfo.startColumn,
        endColumn: wordInfo.endColumn,
      };

      const suggestions: any[] = [];

      // ==========================================
      // Context 1: Dot Access (객체 메서드 호출)
      // ==========================================
      const isDotAccess = textUntilPosition.trimEnd().endsWith('.');
      const dotMatch = textUntilPosition.match(/([a-zA-Z_0-9]+)\.\s*$/);
      const targetObject = dotMatch ? dotMatch[1].toLowerCase() : '';

      if (isDotAccess || targetObject) {
        // 1-A. random 모듈 메서드
        if (targetObject === 'random') {
          STDLIB_SUGGESTIONS.filter((s) => s.label.startsWith('random.')).forEach((s) => {
            const cleanLabel = s.label.replace('random.', '');
            suggestions.push({
              label: cleanLabel,
              kind: monaco.languages.CompletionItemKind.Function,
              insertText: s.insertText.replace('random.', ''),
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              detail: s.detail,
              documentation: s.doc,
              range,
              sortText: s.sort,
            });
          });
          return { suggestions };
        }

        // 1-B. math 모듈 메서드
        if (targetObject === 'math') {
          STDLIB_SUGGESTIONS.filter((s) => s.label.startsWith('math.')).forEach((s) => {
            const cleanLabel = s.label.replace('math.', '');
            suggestions.push({
              label: cleanLabel,
              kind: monaco.languages.CompletionItemKind.Function,
              insertText: s.insertText.replace('math.', ''),
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              detail: s.detail,
              documentation: s.doc,
              range,
              sortText: s.sort,
            });
          });
          return { suggestions };
        }

        const isCLI = currentCompletionContext.executionMode === 'text';

        // 1-C. 터틀 객체 (t., turtle., pen.) - GUI 모드일 때만 터틀 메서드 제공
        if (!isCLI && ['t', 'turtle', 'pen', 'my_turtle'].includes(targetObject)) {
          TURTLE_METHODS.forEach((m) => {
            suggestions.push({
              label: m.label,
              kind: monaco.languages.CompletionItemKind.Method,
              insertText: m.insertText,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              detail: m.detail,
              documentation: m.doc,
              range,
              sortText: m.sort,
            });
          });
          return { suggestions };
        }

        // 1-D. 일반 객체 도트 접근 (문자열, 리스트, 딕셔너리 메서드 풍부하게 제공)
        // String methods
        STRING_METHODS.forEach((m) => {
          suggestions.push({
            label: m.label,
            kind: monaco.languages.CompletionItemKind.Method,
            insertText: m.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: `(str) ${m.detail}`,
            documentation: m.doc,
            range,
            sortText: `0_${m.sort}`,
          });
        });

        // List methods
        LIST_METHODS.forEach((m) => {
          suggestions.push({
            label: m.label,
            kind: monaco.languages.CompletionItemKind.Method,
            insertText: m.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: `(list) ${m.detail}`,
            documentation: m.doc,
            range,
            sortText: `1_${m.sort}`,
          });
        });

        // Dict methods
        DICT_METHODS.forEach((m) => {
          suggestions.push({
            label: m.label,
            kind: monaco.languages.CompletionItemKind.Method,
            insertText: m.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: `(dict) ${m.detail}`,
            documentation: m.doc,
            range,
            sortText: `2_${m.sort}`,
          });
        });

        // Turtle methods fallback (GUI 모드일 때만 맨 끝 보조 순위로 제공)
        if (!isCLI) {
          TURTLE_METHODS.forEach((m) => {
            suggestions.push({
              label: m.label,
              kind: monaco.languages.CompletionItemKind.Method,
              insertText: m.insertText,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              detail: `(turtle) ${m.detail}`,
              documentation: m.doc,
              range,
              sortText: `9_${m.sort}`,
            });
          });
        }

        return { suggestions };
      }

      const isCLI = currentCompletionContext.executionMode === 'text';

      // ==========================================
      // Context 2: 문자열 내부 (GUI 모드일 때 색상 이름 추천)
      // ==========================================
      const isInsideString = (textUntilPosition.match(/"/g) || []).length % 2 === 1 ||
                             (textUntilPosition.match(/'/g) || []).length % 2 === 1;

      if (isInsideString) {
        if (!isCLI) {
          COLOR_SUGGESTIONS.forEach((c) => {
            suggestions.push({
              label: c.label,
              kind: monaco.languages.CompletionItemKind.Color,
              insertText: c.label,
              detail: `색상: ${c.label} (${c.hex})`,
              documentation: `선/배경 색상으로 사용할 수 있는 표준 색상 이름입니다. (${c.hex})`,
              range,
              sortText: c.sort,
            });
          });
        }
        return { suggestions };
      }

      // ==========================================
      // Context 3: 일반 코딩 환경 (문제별 & 모드별 최적화 정렬)
      // ==========================================
      
      // 0순위: 현재 문제 지문, 힌트, 입출력 예시 키워드 기반 맞춤 스니펫 (구구단, 별찍기, 학점, 합계, 입출력 등)
      const problemSnippets = getProblemSpecificSnippets(currentCompletionContext, monaco, range);
      problemSnippets.forEach((s) => suggestions.push(s));

      if (isCLI) {
        // [CLI 모드] 터틀 그래픽 완전 배제, CLI 입출력 & 내장함수 & 제어문 최우선 추천
        // 1순위: CLI 핵심 입출력 (print, f-string, input, map(int, input().split()), etc.)
        CLI_IO_SNIPPETS.forEach((s) => {
          suggestions.push({
            label: s.label,
            kind: s.kind,
            insertText: s.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: s.detail,
            documentation: s.doc,
            range,
            sortText: `0_01_${s.sort}`,
          });
        });

        // 2순위: 파이썬 핵심 내장함수 (len, range, sum, max, min, str, int, list, dict 등)
        PYTHON_BUILTINS.forEach((b) => {
          suggestions.push({
            label: b.label,
            kind: b.kind,
            insertText: b.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: b.detail,
            documentation: b.doc,
            range,
            sortText: `0_02_${b.sort}`,
          });
        });

        // 3순위: 파이썬 제어문 & 필수 알고리즘 스니펫 (for, while, if, def 등)
        PYTHON_SNIPPETS.forEach((s) => {
          suggestions.push({
            label: s.label,
            kind: s.kind,
            insertText: s.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: s.detail,
            documentation: s.doc,
            range,
            sortText: `1_${s.sort}`,
          });
        });

        // 4순위: 표준 라이브러리 (random, math 등)
        STDLIB_SUGGESTIONS.forEach((s) => {
          suggestions.push({
            label: s.label,
            kind: s.kind,
            insertText: s.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: s.detail,
            documentation: s.doc,
            range,
            sortText: `2_${s.sort}`,
          });
        });
      } else {
        // [GUI 모드] 터틀 그래픽 메서드 최우선 순위 정렬
        // 1순위: 터틀 그래픽 메서드 (t.forward, t.circle, forward, right 등)
        TURTLE_METHODS.forEach((m) => {
          suggestions.push({
            label: `t.${m.label}`,
            kind: monaco.languages.CompletionItemKind.Method,
            insertText: `t.${m.insertText}`,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: `t.${m.detail}`,
            documentation: m.doc,
            range,
            sortText: `0_01_${m.sort}`,
          });
          suggestions.push({
            label: m.label,
            kind: monaco.languages.CompletionItemKind.Method,
            insertText: m.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: m.detail,
            documentation: m.doc,
            range,
            sortText: `0_02_${m.sort}`,
          });
        });

        // 2순위: 터틀에서 자주 쓰이는 루프 & 파이썬 제어문 스니펫
        PYTHON_SNIPPETS.forEach((s) => {
          suggestions.push({
            label: s.label,
            kind: s.kind,
            insertText: s.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: s.detail,
            documentation: s.doc,
            range,
            sortText: `1_${s.sort}`,
          });
        });

        // 3순위: 파이썬 핵심 내장함수 & 입출력
        CLI_IO_SNIPPETS.forEach((s) => {
          suggestions.push({
            label: s.label,
            kind: s.kind,
            insertText: s.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: s.detail,
            documentation: s.doc,
            range,
            sortText: `2_${s.sort}`,
          });
        });

        PYTHON_BUILTINS.forEach((b) => {
          suggestions.push({
            label: b.label,
            kind: b.kind,
            insertText: b.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: b.detail,
            documentation: b.doc,
            range,
            sortText: `2_${b.sort}`,
          });
        });

        // 4순위: 표준 라이브러리 (random, math 등)
        STDLIB_SUGGESTIONS.forEach((s) => {
          suggestions.push({
            label: s.label,
            kind: s.kind,
            insertText: s.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: s.detail,
            documentation: s.doc,
            range,
            sortText: `3_${s.sort}`,
          });
        });
      }

      return { suggestions };
    },
  });
}
