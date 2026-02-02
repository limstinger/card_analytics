from flask import Flask, render_template, request, jsonify
import pandas as pd
from db import engine

app = Flask(__name__)

BASE_VIEW = "card_analytics.v_card_sales"

@app.route("/")
def dashboard():
    return render_template("dashboard.html")


def _read(sql: str, params=None) -> pd.DataFrame:
    return pd.read_sql(sql, engine, params=params)


def _filters_from_args():
    """
    공통 필터 파라미터
    - cty_rgn_no: 시군구 코드 (예: 하남시 41450)
    - admi_cty_no: 행정동 코드 (있으면 더 좁히기)
    - from_ymd, to_ymd: YYYYMMDD (int로 비교)
    """
    where = []
    params = {}

    cty = request.args.get("cty_rgn_no")
    admi = request.args.get("admi_cty_no")
    ymd_from = request.args.get("from_ymd")
    ymd_to = request.args.get("to_ymd")

    if cty:
        where.append("cty_rgn_no = %(cty)s")
        params["cty"] = str(cty)

    if admi:
        where.append("admi_cty_no = %(admi)s")
        params["admi"] = str(admi)

    # ta_ymd는 int(YYYYMMDD)로 저장되어 있으니 범위 비교 가능
    if ymd_from:
        where.append("ta_ymd >= %(from_ymd)s")
        params["from_ymd"] = int(ymd_from)

    if ymd_to:
        where.append("ta_ymd <= %(to_ymd)s")
        params["to_ymd"] = int(ymd_to)

    clause = (" AND " + " AND ".join(where)) if where else ""
    return clause, params


# (선택) 코드->이름 매핑: 없어도 됨. 있으면 드롭다운/지도 라벨링 쉬움.
REGION_NAME_MAP = {
    "41450": "하남시",
    "41590": "화성시",
    "41463": "용인시 기흥구",
    "41461": "용인시 처인구",
    "41465": "용인시 수지구"

    # 필요하면 여기에 계속 추가
}

@app.route("/api/amt_by_region")
def api_amt_by_region():
    clause, params = _filters_from_args()
    sql = f"""
    SELECT cty_rgn_no,
           SUM(amt) AS amt,
           SUM(cnt) AS cnt
    FROM {BASE_VIEW}
    WHERE 1=1
    {clause}
    GROUP BY cty_rgn_no
    ORDER BY cty_rgn_no;
    """
    df = _read(sql, params=params)
    records = df.to_dict(orient="records")
    for r in records:
        r["cty_rgn_name"] = REGION_NAME_MAP.get(str(r["cty_rgn_no"]), None)
    return jsonify(records)




@app.route("/api/whoami")
def api_whoami():
    sql = """
    SELECT
      current_database() AS db,
      current_user AS "user",
      inet_server_addr()::text AS server_ip,
      inet_server_port() AS port;
    """
    df = _read(sql)
    return jsonify(df.iloc[0].to_dict())


@app.route("/api/regions")
def api_regions():
    """
    지역 리스트(시군구/행정동) 반환
    프론트에서 드롭다운/지도 클릭 데이터로 사용
    """
    clause, params = _filters_from_args()  # 기간 필터 적용 가능 (원하면)
    sql = f"""
    SELECT DISTINCT
      cty_rgn_no,
      admi_cty_no
    FROM {BASE_VIEW}
    WHERE 1=1
    {clause}
    ORDER BY cty_rgn_no, admi_cty_no;
    """
    df = _read(sql, params=params)

    # 사람이 보기 좋게 name을 붙여서 주고 싶으면(없어도 동작함)
    records = df.to_dict(orient="records")
    for r in records:
        r["cty_rgn_name"] = REGION_NAME_MAP.get(str(r["cty_rgn_no"]), None)

    return jsonify(records)


@app.route("/api/kpi")
def api_kpi():
    clause, params = _filters_from_args()
    sql = f"""
    SELECT
      COALESCE(SUM(amt),0) AS total_amt,
      COALESCE(SUM(cnt),0) AS total_cnt,
      COUNT(*) AS rows
    FROM {BASE_VIEW}
    WHERE 1=1
    {clause}
    """
    df = _read(sql, params=params)
    return jsonify(df.iloc[0].to_dict())


@app.route("/api/amt_by_hour")
def api_amt_by_hour():
    clause, params = _filters_from_args()
    sql = f"""
    SELECT hour, SUM(amt) AS amt
    FROM {BASE_VIEW}
    WHERE 1=1
    {clause}
    GROUP BY hour
    ORDER BY hour;
    """
    df = _read(sql, params=params)
    return jsonify(df.to_dict(orient="records"))


@app.route("/api/amt_by_day")
def api_amt_by_day():
    """
    요일(day)별 소비금액 (추가 분석)
    """
    clause, params = _filters_from_args()
    sql = f"""
    SELECT day, SUM(amt) AS amt, SUM(cnt) AS cnt
    FROM {BASE_VIEW}
    WHERE 1=1
    {clause}
    GROUP BY day
    ORDER BY day;
    """
    df = _read(sql, params=params)
    return jsonify(df.to_dict(orient="records"))


@app.route("/api/top_biz")
def api_top_biz():
    """
    업종 TOP N (기본 10)
    """
    clause, params = _filters_from_args()

    # n은 안전하게 제한 + 파라미터 바인딩
    n = int(request.args.get("n", 10))
    n = min(max(n, 1), 50)
    params["n"] = n

    sql = f"""
    SELECT card_tpbuz_nm_2 AS biz,
           SUM(amt) AS amt,
           SUM(cnt) AS cnt,
           CASE WHEN SUM(cnt) = 0 THEN 0 ELSE SUM(amt) / SUM(cnt) END AS avg_ticket
    FROM {BASE_VIEW}
    WHERE 1=1
    {clause}
    GROUP BY card_tpbuz_nm_2
    ORDER BY amt DESC
    LIMIT %(n)s;
    """
    df = _read(sql, params=params)
    return jsonify(df.to_dict(orient="records"))


@app.route("/api/sex_age")
def api_sex_age():
    clause, params = _filters_from_args()
    sql = f"""
    SELECT sex, age, SUM(amt) AS amt, SUM(cnt) AS cnt
    FROM {BASE_VIEW}
    WHERE 1=1
    {clause}
    GROUP BY sex, age
    ORDER BY sex, age;
    """
    df = _read(sql, params=params)
    return jsonify(df.to_dict(orient="records"))


@app.route("/api/top_regions")
def api_top_regions():
    """
    시군구별 TOP N (amt 기준)
    """
    clause, params = _filters_from_args()
    n = int(request.args.get("n", 10))
    n = min(max(n, 1), 50)
    params["n"] = n

    sql = f"""
    SELECT cty_rgn_no,
           SUM(amt) AS amt,
           SUM(cnt) AS cnt,
           COUNT(*) AS rows
    FROM {BASE_VIEW}
    WHERE 1=1
    {clause}
    GROUP BY cty_rgn_no
    ORDER BY amt DESC
    LIMIT %(n)s;
    """
    df = _read(sql, params=params)
    records = df.to_dict(orient="records")
    for r in records:
        r["cty_rgn_name"] = REGION_NAME_MAP.get(str(r["cty_rgn_no"]), None)
    return jsonify(records)


if __name__ == "__main__":
    app.run(debug=True)
