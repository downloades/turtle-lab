import asyncio
from datetime import datetime, timezone
from sqlalchemy import select, delete
from .database import engine, AsyncSessionLocal, Base
from .models import Admin, Group, Student, Activity, ActivityGroup, Lesson
from .auth import hash_password
from .migrate import auto_migrate_db

STUDENTS_DATA = [
    ("20000", "김치동", None),
]

LESSONS_DATA = [
    {
        "order_index": 1,
        "title": "01 Turtle 시작하기 - 기본 이동",
        "description": "Turtle 그래픽의 첫걸음입니다!\n`forward(거리)`는 거북이를 앞으로 이동시키고, `right(각도)`는 오른쪽으로 회전시킵니다.\n\n🎯 미션: 'ㄱ' 모양을 완성해보세요!",
        "starter_code": """import turtle

t = turtle.Turtle()
t.pensize(3)
t.color("#2563eb")

# 1. 앞으로 100 픽셀 전진
t.forward(100)

# 2. 오른쪽으로 90도 회전하고 앞으로 100 픽셀 전진하여 'ㄱ' 모양을 완성해보세요!
# 여기에 코드를 작성하세요 (t.right(...), t.forward(...))
""",
        "solution_code": """import turtle

t = turtle.Turtle()
t.pensize(3)
t.color("#2563eb")

t.forward(100)
t.right(90)
t.forward(100)
""",
        "hints": "1. t.forward(100) 명령으로 거북이를 앞으로 100 픽셀 전진시킵니다.\n2. t.right(90) 명령으로 오른쪽으로 90도 회전한 후 다시 t.forward(100)을 실행합니다.",
        "input_example": "# 입력값 없음 (기본 명령 실행)",
        "output_example": "파란색 굵은 'ㄱ' 자 모양 선이 캔버스에 그려집니다.\n시작 위치: (0, 0) -> (100, 0) -> (100, -100)",
        "optional": False
    },
    {
        "order_index": 2,
        "title": "02 기본 이동 - 정사각형",
        "description": "네 변의 길이와 회전 각도가 같은 정사각형을 그려봅시다.\n반복문 `for i in range(4):`를 사용하면 짧고 깔끔하게 그릴 수 있습니다.\n\n🎯 미션: 반복문 안에 들어갈 명령어를 채워 정사각형을 완성하세요!",
        "starter_code": """import turtle

t = turtle.Turtle()
t.pensize(3)
t.color("#10b981")

# 4번 반복하여 한 변의 길이가 100인 정사각형을 완성해보세요!
for i in range(4):
    # 여기에 코드를 작성하세요 (t.forward(...), t.right(...))
    pass
""",
        "solution_code": """import turtle

t = turtle.Turtle()
t.pensize(3)
t.color("#10b981")

for i in range(4):
    t.forward(100)
    t.right(90)
""",
        "hints": "정사각형은 4개의 같은 길이 변과 90도 회전으로 이루어집니다.\nfor i in range(4): 블록 안에 t.forward(100)과 t.right(90)을 들여쓰기하여 작성하세요.",
        "input_example": "# 반복 횟수: 4\n# 한 변의 길이: 100",
        "output_example": "초록색 닫힌 정사각형이 그려집니다.\n둘레 길이: 400px",
        "optional": False
    },
    {
        "order_index": 3,
        "title": "03 사각형 만들기 - 다각형과 채우기",
        "description": "`begin_fill()`과 `end_fill()`을 사용하면 도형 내부를 예쁜 색으로 채울 수 있습니다.\n\n🎯 미션: 채우기 시작과 끝 사이에 4변을 그려 색칠된 사각형을 완성해보세요!",
        "starter_code": """import turtle

t = turtle.Turtle()
t.pensize(2)
t.color("#ef4444")
t.fillcolor("#fca5a5")

# 색 채우기 시작
t.begin_fill()

# 사각형을 그리고 색을 채워보세요! (한 변의 길이 120, 90도 회전)
# 여기에 반복문 코드를 작성하세요 (for i in range(4): ...)


# 색 채우기 완료
t.end_fill()
""",
        "solution_code": """import turtle

t = turtle.Turtle()
t.pensize(2)
t.color("#ef4444")
t.fillcolor("#fca5a5")

t.begin_fill()
for i in range(4):
    t.forward(120)
    t.right(90)
t.end_fill()
""",
        "hints": "1. t.begin_fill()과 t.end_fill() 사이에 닫힌 도형(예: 사각형)을 그리면 내부가 fillcolor로 채워집니다.\n2. for i in range(4): 반복문으로 t.forward(120), t.right(90)을 실행하세요.",
        "input_example": "# 선 색: #ef4444, 채우기 색: #fca5a5\n# 크기: 120px",
        "output_example": "빨간 테두리에 연분홍색으로 칠해진 정사각형이 그려집니다.",
        "optional": False
    },
    {
        "order_index": 4,
        "title": "04 반복문 - 계단 및 나선형",
        "description": "반복 변수 `i`를 활용하면 매 반복마다 조금씩 커지는 역동적인 나선형을 만들 수 있습니다.\n\n🎯 미션: 반복마다 `i * 3` 만큼 전진하고 90도 회전하도록 코드를 완성해보세요.",
        "starter_code": """import turtle

t = turtle.Turtle()
t.speed(8)
t.color("#8b5cf6")

# 반복 변수 i를 활용해 점점 커지는 나선형을 완성해보세요!
for i in range(50):
    # i * 3 만큼 앞으로 가고, 오른쪽으로 90도 회전
    # 여기에 코드를 작성하세요
    pass
""",
        "solution_code": """import turtle

t = turtle.Turtle()
t.speed(8)
t.color("#8b5cf6")

for i in range(50):
    t.forward(i * 3)
    t.right(90)
""",
        "hints": "for i in range(50): 에서 i는 0부터 49까지 증가합니다. 반복문 안에 t.forward(i * 3)과 t.right(90)을 들여쓰기하여 작성해보세요.",
        "input_example": "# 반복 횟수: 50\n# 각도: 90도",
        "output_example": "보라색 사각 나선형 소용돌이가 중심에서 바깥으로 커지며 그려집니다.",
        "optional": False
    },
    {
        "order_index": 5,
        "title": "05 Pattern 만들기 - 회전 각도 변형",
        "description": "각도를 90도에서 91도로 살짝만 바꿔도 신기하고 아름다운 소용돌이 패턴이 나타납니다!\n\n🎯 미션: `i * 2`만큼 전진하고 91도 회전시켜 기하학 패턴을 만드세요.",
        "starter_code": """import turtle

t = turtle.Turtle()
t.speed(0)  # 가장 빠른 속도
t.color("#06b6d4")

# 각도를 91도로 회전시켜 화려한 소용돌이 패턴을 만들어보세요!
for i in range(100):
    # 여기에 코드를 작성하세요 (t.forward(i * 2), t.right(91))
    pass
""",
        "solution_code": """import turtle

t = turtle.Turtle()
t.speed(0)
t.color("#06b6d4")

for i in range(100):
    t.forward(i * 2)
    t.right(91)
""",
        "hints": "t.forward(i * 2)로 점진적으로 선의 길이를 늘리고, t.right(91)을 주어 90도에서 1도 어긋난 환상적인 나선 패턴을 생성합니다.",
        "input_example": "# 회전 각도: 91도\n# 반복: 100회",
        "output_example": "시안(Cyan) 색상의 100회 회전 기하학 나선 패턴이 생성됩니다.",
        "optional": False
    },
    {
        "order_index": 6,
        "title": "06 Customize - 배경과 펜 스타일링",
        "description": "`turtle.Screen()`으로 캔버스 배경색을 검정(`black`)으로 바꾸고 다양한 펜 색상 리스트를 활용해 무지개 나선을 만들어봅시다.\n\n🎯 미션: 리스트 색상을 순환하며 적용해 아름다운 다채색 나선을 그려보세요!",
        "starter_code": """import turtle

screen = turtle.Screen()
screen.bgcolor("#111827")

t = turtle.Turtle()
t.speed(0)
t.pensize(2)

colors = ["#f87171", "#fbbf24", "#34d399", "#60a5fa", "#a78bfa", "#f472b6"]

# 무지개 색상 리스트를 순환하며 다채로운 패턴을 완성해보세요!
for i in range(120):
    # 1. 색상 선택: t.color(colors[i % len(colors)])
    # 2. 이동 및 회전 작성 (예: t.forward(i * 1.5), t.right(59))
    pass
""",
        "solution_code": """import turtle

screen = turtle.Screen()
screen.bgcolor("#111827")

t = turtle.Turtle()
t.speed(0)
t.pensize(2)

colors = ["#f87171", "#fbbf24", "#34d399", "#60a5fa", "#a78bfa", "#f472b6"]

for i in range(120):
    t.color(colors[i % len(colors)])
    t.forward(i * 1.5)
    t.right(59)
""",
        "hints": "colors[i % len(colors)] 문법을 사용하면 리스트에 있는 6가지 색상이 순환하면서 적용됩니다.\nt.forward(i * 1.5)와 t.right(59)를 적용해보세요.",
        "input_example": "# 배경: 다크 그레이 (#111827)\n# 6가지 무지개 색상",
        "output_example": "다크 배경 위에 6색 무지개 나선형 기하학 무늬가 펼쳐집니다.",
        "optional": False
    },
    {
        "order_index": 7,
        "title": "07 Random Art (선택) - 난수 패턴",
        "description": "[선택 과정] `import random` 모듈을 사용해 거북이가 매번 무작위 거리와 각도로 움직이는 브라운 운동 예술을 만들어보세요.\n\n🎯 미션: random 모듈 함수를 활용하여 무작위 경로를 생성하세요.",
        "starter_code": """import turtle
import random

screen = turtle.Screen()
screen.bgcolor("#0f172a")

t = turtle.Turtle()
t.speed(0)
t.pensize(2)

colors = ["#38bdf8", "#818cf8", "#c084fc", "#f472b6", "#fb7185"]

# random 모듈을 활용해 무작위 예술을 만들어보세요!
for i in range(150):
    # 여기에 코드를 작성하세요
    # 힌트:
    # t.color(random.choice(colors))
    # t.forward(random.randint(10, 40))
    # t.right(random.randint(0, 360))
    pass
""",
        "solution_code": """import turtle
import random

screen = turtle.Screen()
screen.bgcolor("#0f172a")

t = turtle.Turtle()
t.speed(0)
t.pensize(2)

colors = ["#38bdf8", "#818cf8", "#c084fc", "#f472b6", "#fb7185"]

for i in range(150):
    t.color(random.choice(colors))
    t.forward(random.randint(10, 40))
    t.right(random.randint(0, 360))
""",
        "hints": "random.choice(colors)는 색상 중 하나를 무작위로 고르고, random.randint(a, b)는 a부터 b 사이의 무작위 정수를 반환합니다.",
        "input_example": "# 랜덤 거리: 10~40px\n# 랜덤 각도: 0~360도",
        "output_example": "무작위 선들이 자유롭게 뻗어나가는 현대 추상화 형태가 그려집니다.",
        "optional": True
    },
    {
        "order_index": 8,
        "title": "08 Flower (선택) - 꽃잎 그리기",
        "description": "[선택 과정] `circle(반지름)` 명령어로 원을 반복 회전시켜 화려한 꽃 문양을 디자인해보세요.\n\n🎯 미션: 원 그리기와 회전을 조합해 36장의 꽃잎을 완성하세요!",
        "starter_code": """import turtle

screen = turtle.Screen()
screen.bgcolor("#090d16")

t = turtle.Turtle()
t.speed(0)
t.color("#fb7185")

# t.circle(반지름) 명령과 회전을 반복하여 화려한 꽃송이를 완성해보세요!
for i in range(36):
    # 여기에 코드를 작성하세요 (t.circle(70), t.right(10))
    pass
""",
        "solution_code": """import turtle

screen = turtle.Screen()
screen.bgcolor("#090d16")

t = turtle.Turtle()
t.speed(0)
t.color("#fb7185")

for i in range(36):
    t.circle(70)
    t.right(10)
""",
        "hints": "원(circle)을 36번 반복해서 그리고, 매번 오른쪽으로 10도씩 회전(36 x 10 = 360도)하면 원들이 겹쳐지며 꽃 모양이 완성됩니다.",
        "input_example": "# 원 반지름: 70\n# 회전 각도: 10도 (36회 반복)",
        "output_example": "36장의 꽃잎이 원형으로 배치된 정교한 꽃 문양이 그려집니다.",
        "optional": True
    },
    {
        "order_index": 9,
        "title": "09 Coordinate Art (선택) - 좌표 이동",
        "description": "[선택 과정] `penup()`으로 펜을 들고 `goto(x, y)`로 특정 좌표로 이동한 후 `pendown()`으로 그림을 그리는 기술을 익혀보세요.\n\n🎯 미션: 별을 그리는 함수를 정의하고 여러 위치에 별들을 수놓아보세요!",
        "starter_code": """import turtle

screen = turtle.Screen()
screen.bgcolor("#1e1b4b")

t = turtle.Turtle()
t.speed(0)

# 별을 그리는 함수 정의
def draw_star(x, y, size, color_name):
    t.penup()
    t.goto(x, y)
    t.pendown()
    t.color(color_name)
    t.begin_fill()
    # 5개의 꼭짓점을 가진 별을 완성해보세요! (5번 반복, t.forward(size), t.right(144))
    for _ in range(5):
        # 여기에 코드를 작성하세요
        pass
    t.end_fill()

# 밤하늘에 원하는 위치와 크기로 별들을 수놓아보세요!
draw_star(-100, 50, 60, "#fbbf24")
# 추가 별들을 호출해보세요 (예: draw_star(80, 80, 40, "#f472b6"))
""",
        "solution_code": """import turtle

screen = turtle.Screen()
screen.bgcolor("#1e1b4b")

t = turtle.Turtle()
t.speed(0)

def draw_star(x, y, size, color_name):
    t.penup()
    t.goto(x, y)
    t.pendown()
    t.color(color_name)
    t.begin_fill()
    for _ in range(5):
        t.forward(size)
        t.right(144)
    t.end_fill()

draw_star(-100, 50, 60, "#fbbf24")
draw_star(80, 80, 40, "#f472b6")
draw_star(0, -60, 50, "#38bdf8")
draw_star(120, -70, 30, "#a78bfa")
""",
        "hints": "별(오각별)은 forward(size) 후 right(144)를 5번 반복하면 그려집니다.\npenup()과 goto(x,y), pendown()을 사용하면 선을 긋지 않고 원하는 위치로 순간이동할 수 있습니다.",
        "input_example": "# 별 좌표: (-100, 50), (80, 80) 등\n# 크기: 30~60",
        "output_example": "밤하늘 배경에 여러 크기와 색상의 채워진 별들이 배치됩니다.",
        "optional": True
    },
    {
        "order_index": 10,
        "title": "10 Free Lab (선택) - 자유 작품 제작 & 제출",
        "description": "[선택 과정] 배운 모든 Turtle 명령을 종합하여 나만의 독창적인 예술 작품을 완성하고 우측 상단의 [작품 제출] 버튼을 눌러 갤러리에 제출해보세요!",
        "starter_code": """import turtle
import random

screen = turtle.Screen()
screen.bgcolor("#0b0f19")

t = turtle.Turtle()
t.speed(0)
t.pensize(2)

# 지금까지 배운 반복문, 조건문, 함수, 색상, random 등을 활용하여
# 나만의 멋진 독창적인 그래픽 작품을 자유롭게 코딩해보세요!

# 🎯 자유롭게 코드를 작성하세요
""",
        "solution_code": """import turtle
import random

screen = turtle.Screen()
screen.bgcolor("#0b0f19")

t = turtle.Turtle()
t.speed(0)
t.pensize(2)

colors = ["#38bdf8", "#818cf8", "#c084fc", "#f472b6", "#34d399", "#fbbf24"]

for i in range(120):
    t.color(colors[i % len(colors)])
    t.forward(i * 2)
    t.left(89)
""",
        "hints": "자유 창작 과제입니다. 선 굵기(pensize), 색상 목록(colors), 속도(speed), 원(circle), 별(draw_star), 무작위(random) 등을 조합해 나만의 작품을 만들고 우측 상단 [작품 제출]을 눌러보세요!",
        "input_example": "# 자유 입력 / 창작 프로젝트",
        "output_example": "학생의 독창적인 아이디어가 담긴 자유로운 터틀 그래픽 작품",
        "optional": True
    },
]

async def seed_database():
    await auto_migrate_db()
        
    async with AsyncSessionLocal() as session:
        # 1. Admin account (Default credentials: admin / admin1234!@)
        admin_stmt = select(Admin).where(Admin.username == "admin")
        res = await session.execute(admin_stmt)
        admin = res.scalar_one_or_none()
        if not admin:
            admin = Admin(
                username="admin",
                password_hash=hash_password("admin1234!@"),
                role="SUPERADMIN",
                name="최고 관리자",
                is_active=True,
                created_at=datetime.now(timezone.utc)
            )
            session.add(admin)
            print("Created default admin: admin / admin1234!@")
        else:
            # Ensure admin password and role is set
            admin.password_hash = hash_password("admin1234!@")
            admin.role = "SUPERADMIN"
            if not admin.name:
                admin.name = "최고 관리자"
        # 2. Default student (Only created if doesn't exist - never deletes other students!)
        s_stmt = select(Student).where(Student.student_number == "20000")
        s_res = await session.execute(s_stmt)
        stu = s_res.scalar_one_or_none()
        if not stu:
            stu = Student(
                student_number="20000",
                name="김치동",
                group_id=None,
                active=True,
                created_at=datetime.now(timezone.utc)
            )
            session.add(stu)
            print("Seeded default student: 20000 / 김치동")
            
        # 3. Activity
        act_stmt = select(Activity).where(Activity.title == "Python Turtle Art")
        act_res = await session.execute(act_stmt)
        activity = act_res.scalar_one_or_none()
        if not activity:
            activity = Activity(
                title="Python Turtle Art",
                description="Python Turtle 기초 및 인터랙티브 그래픽 실습 활동",
                status="RUNNING",
                allow_after_activity=True,
                created_at=datetime.now(timezone.utc),
                started_at=datetime.now(timezone.utc)
            )
            session.add(activity)
            await session.flush()
                
            for l_info in LESSONS_DATA:
                lesson = Lesson(
                    activity_id=activity.id,
                    order_index=l_info["order_index"],
                    title=l_info["title"],
                    description=l_info["description"],
                    starter_code=l_info["starter_code"],
                    solution_code=l_info.get("solution_code", l_info["starter_code"]),
                    hints=l_info.get("hints", ""),
                    input_example=l_info.get("input_example", ""),
                    output_example=l_info.get("output_example", ""),
                    optional=l_info["optional"]
                )
                session.add(lesson)
            print("Created default activity 'Python Turtle Art' with 10 lessons.")
        else:
            if "동아리" in (activity.description or ""):
                activity.description = "Python Turtle 기초 및 인터랙티브 그래픽 실습 활동"
            
            # Update all lessons with updated starter_code, solution_code, hints, input_example, output_example
            for l_info in LESSONS_DATA:
                l_stmt = select(Lesson).where(Lesson.activity_id == activity.id, Lesson.order_index == l_info["order_index"])
                l_res = await session.execute(l_stmt)
                l_obj = l_res.scalar_one_or_none()
                if l_obj:
                    l_obj.title = l_info["title"]
                    l_obj.description = l_info["description"]
                    l_obj.starter_code = l_info["starter_code"]
                    l_obj.solution_code = l_info.get("solution_code", l_info["starter_code"])
                    l_obj.hints = l_info.get("hints", "")
                    l_obj.input_example = l_info.get("input_example", "")
                    l_obj.output_example = l_info.get("output_example", "")
                    l_obj.optional = l_info["optional"]
                else:
                    l_new = Lesson(
                        activity_id=activity.id,
                        order_index=l_info["order_index"],
                        title=l_info["title"],
                        description=l_info["description"],
                        starter_code=l_info["starter_code"],
                        solution_code=l_info.get("solution_code", l_info["starter_code"]),
                        hints=l_info.get("hints", ""),
                        input_example=l_info.get("input_example", ""),
                        output_example=l_info.get("output_example", ""),
                        optional=l_info["optional"]
                    )
                    session.add(l_new)
            
        await session.commit()
        print("Database seed completed successfully!")

if __name__ == "__main__":
    asyncio.run(seed_database())
