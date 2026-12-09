import asyncio
import time
import httpx
import websockets
import json

BASE_HTTP = "http://127.0.0.1:8000"
BASE_WS = "ws://127.0.0.1:8000"

async def simulate_student_client(student_id: int, s_num: str, s_name: str, duration_sec: int = 10):
    async with httpx.AsyncClient(base_url=BASE_HTTP) as client:
        # 1. Login
        login_res = await client.post("/api/auth/student/login", json={"student_number": s_num, "name": s_name})
        if login_res.status_code != 200:
            print(f"[{s_num}] Login failed: {login_res.text}")
            return False
            
        token = login_res.headers.get("X-Session-Token")
        
        # 2. Connect WebSocket
        ws_url = f"{BASE_WS}/ws?token={token}&role=student"
        async with websockets.connect(ws_url) as ws:
            print(f"[{s_num}] WebSocket connected successfully.")
            
            # Send initial view event
            await ws.send(json.dumps({"type": "lesson_view", "lesson_id": 1}))
            
            # 3. Save work periodically
            start_time = time.time()
            save_count = 0
            while time.time() - start_time < duration_sec:
                save_count += 1
                code = f"import turtle\n# Run {save_count} by {s_name}\nt = turtle.Turtle()\nt.forward({save_count * 10})\n"
                save_res = await client.post(
                    "/api/work/save",
                    json={"activity_id": 1, "lesson_id": 1, "code": code},
                    headers={"X-Session-Token": token}
                )
                if save_res.status_code == 200:
                    print(f"[{s_num}] Save #{save_count} OK (run_count={save_res.json().get('run_count')})")
                else:
                    print(f"[{s_num}] Save #{save_count} FAILED: {save_res.text}")
                    return False
                    
                # Send heartbeat ping
                await ws.send(json.dumps({"type": "ping"}))
                
                # Receive messages
                try:
                    msg = await asyncio.wait_for(ws.recv(), timeout=1.0)
                except asyncio.TimeoutError:
                    pass
                    
                await asyncio.sleep(1.5)
                
            print(f"[{s_num}] Finished simulation successfully with {save_count} saves.")
            return True

async def main():
    print("Starting 35 Concurrent Student Simulation Load Test...")
    tasks = []
    
    # Generate 35 student numbers (2101 ~ 2135)
    names = [
        "김민수", "이서윤", "박지훈", "최수아", "정도현", "강예은", "조우진", "윤하은", "장민재", "임서진",
        "한지우", "오승현", "서채원", "신준호", "권다은", "황성민", "안소율", "송현우", "유시후", "홍지민",
        "전동현", "고은우", "문가은", "손도윤", "배수현", "백서우", "허건우", "노하린", "남지안", "심태양",
        "하윤아", "곽시온", "성민재", "차은지", "주도현"
    ]
    
    for i in range(1, 36):
        s_num = f"{2100 + i:04d}"
        s_name = names[i - 1]
        tasks.append(simulate_student_client(i, s_num, s_name, duration_sec=5))
        
    results = await asyncio.gather(*tasks, return_exceptions=True)
    successes = [r for r in results if r is True]
    print(f"\n==========================================")
    print(f"35 Client Load Test Results: {len(successes)} / 35 Passed")
    print(f"==========================================")

if __name__ == "__main__":
    asyncio.run(main())
