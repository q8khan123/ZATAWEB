import asyncio
import httpx

async def main():
    async with httpx.AsyncClient() as client:
        r = await client.get("http://localhost:8080/api/market/NIFTY/option-candles?timeframe=1m&limit=5")
        print("Status Code:", r.status_code)
        if r.status_code == 200:
            data = r.json()
            print("Keys:", list(data.keys()))
            print("Strike:", data.get("strike"))
            print("Call Candles Count:", len(data.get("call", [])))
            print("Put Candles Count:", len(data.get("put", [])))
            if data.get("call"):
                print("First Call Candle:", data["call"][0])
                print("Last Call Candle:", data["call"][-1])
            if data.get("put"):
                print("First Put Candle:", data["put"][0])
                print("Last Put Candle:", data["put"][-1])
        else:
            print("Error:", r.text)

if __name__ == "__main__":
    asyncio.run(main())
