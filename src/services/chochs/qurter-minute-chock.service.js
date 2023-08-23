import MinuteCandle from "@/models/minute-candle.model";
import TempQuarterChoch from "@/models/temp-quarter-choch.model";
import {getElapsedMinutesInQuarter} from "@/utils/candle-time";
import QuarterChoch from "@/models/quarter-choch.model";

export async function detectQuarterMinuteChock (){

    const results = [];

    const {primary: primaryData, secondary : secondaryData} = await getOrCreateTempChoch();

    const primary = {...primaryData};

    const secondary = {...secondaryData};

    if (!primary || !secondary) {
        throw new Error("Primary or Secondary CHOCH data not found.");
    }

    const elapsedMinutes = getElapsedMinutesInQuarter(Date.now / 1000);

    const candles = await getElapsedCandles(elapsedMinutes);

    const i = 1 ;

    if (candles.length < 3) return null;

    while (i < candles.length){

        if (primary.type === 'bearish' && primary.base === null) {

            const j = i - 1;

            if (candles[j].high >= candles[i].high) primary.base = candles[j];

            //-----------------------------------------------------------------------//
            //                         find special CH                               //
            //-----------------------------------------------------------------------//

            let lastCircle = null;

            if (results.length > 0) {

                lastCircle = results[results.length - 1];

            } else {

                lastCircle = await QuarterChoch.findOne().sort({index: -1});

            }


            if (lastCircle) {

                if (lastCircle.min.low > candles[i].low) {

                    let maxHigh = -Infinity;
                    let maxHighIndex = -1;

                    for (let k = lastCircle.bullishCh.index; k < i; k++) {

                        if (candles[k].high > maxHigh) {
                            maxHigh = candles[k].high;
                            maxHighIndex = k;
                        }

                    }

                    primary.base = null;
                    primary.bullishCh = lastCircle.bullishCh;
                    primary.bearishCh = candles[i];
                    primary.max = candles[maxHighIndex];


                    results.push({
                        type: primary.type,
                        base : primary.base,
                        break : primary.break,
                        min: primary.min,
                        max: primary.max,
                        bearishCh: primary.bearishCh,
                        bullishCh : primary.bullishCh,
                        breakMin: primary.breakMin,
                        breakMax : primary.breakMax,
                    })

                    primary.type = 'bullish';
                    primary.base = null;
                    primary.break = null;
                    primary.min = null;
                    primary.max = null;
                    primary.bearishCh = null;
                    primary.bullishCh = null;
                    primary.breakMin = null;
                    primary.breakMax = null;

                }

            }

        }



    }

}

export async function chockDetector (candle){

    //===================================================================//
    //                  BEARISH -> WAITING BASE                          //
    //===================================================================//

    if (primary.type === "bearish" && primary.base === null) {

        const previousCandle = await MinuteCandle.findOne({
            index: candle.index - 1,
        });


        if (previousCandle?.high >= candle.high) {
            primary.base = previousCandle;
        }


        //----------------------------------------------------------------//
        //                  Find Special Bearish CHOCH                    //
        //----------------------------------------------------------------//

        const choch = await createBearishSpecialChoch(candle, primary);


        if (choch) {
            return choch;
        }

    }


    if (candle.index < 1) {
        return null;
    }
}



export async function getElapsedCandles(elapsedMinutes) {
    const candles = await MinuteCandle
        .find({})
        .sort({ index: -1 })
        .limit(elapsedMinutes)
        .lean();

    return candles.reverse();
}

//=======================================================================//
//                       GET OR CREATE TEMP CHOCH                        //
//=======================================================================//

export async function getOrCreateTempChoch() {

    let primary = await TempQuarterChoch.findOne({
        name: "primary",
    });


    if (!primary) {

        primary = await TempQuarterChoch.create({

            name: "primary",

            type: "bearish",

            base: null, break: null,

            min: null, max: null,

            bullishCh: null, bearishCh: null,

            breakMin: false, breakMax: false,

        });


        console.log("🟩 Primary CHOCH record created.");

    }


    let secondary = await TempQuarterChoch.findOne({
        name: "secondary",
    });


    if (!secondary) {

        secondary = await TempQuarterChoch.create({

            name: "secondary",

            type: "",

            base: null, break: null,

            min: null, max: null,

            bullishCh: null, bearishCh: null,

            breakMin: false, breakMax: false,

        });


        console.log("🟨 Secondary CHOCH record created.");

    }


    return {
        primary, secondary,
    };
}


async function getBearishMinBreak(base, min, breakMin) {
    const beginTime = breakMin.time - 60;

    const fiveSecondCandles = await fetchFiveSecondCandles({
        countback: 0,
        beginTime,
    });

    const result = {
        breakMin: false,
        breakMax: false,
    };

    // مرحله اول:
    // بررسی اینکه base.high زودتر اتفاق افتاده یا min.low
    for (let i = 0; i < fiveSecondCandles.length; i++) {
        const candle = fiveSecondCandles[i];

        // min.low قبل از base.high
        if (candle.low <= min.low) {
            result.breakMin = false;
            return result;
        }

        // base.high قبل از min.low
        if (candle.high >= base.high) {
            // از اینجا به بعد min حتماً بعد از base اتفاق افتاده
            result.breakMin = true;

            const nextCandles = fiveSecondCandles.slice(i + 1);

            if (!nextCandles.length) {
                return result;
            }

            // پیدا کردن بیشترین high به عنوان max
            const max = nextCandles.reduce((highest, current) => {
                return current.high > highest.high
                    ? current
                    : highest;
            });

            // مرحله دوم:
            // بررسی اینکه max زودتر اتفاق افتاده یا min.low
            for (const nextCandle of nextCandles) {

                // min بعد از base و قبل از max
                if (nextCandle.low <= min.low) {
                    result.breakMax = false;
                    return result;
                }

                // max بعد از base و قبل از min
                if (nextCandle.high >= max.high) {
                    result.breakMax = true;
                    return result;
                }
            }

            return result;
        }
    }

    return result;
}


async function getBullishMaxBreak(base, max, breakMax) {
    const beginTime = breakMax.time - 60;

    const fiveSecondCandles = await fetchFiveSecondCandles({
        countback: 0,
        beginTime,
    });

    const result = {
        breakMax: false,
        breakMin: false,
    };

    // مرحله اول:
    // بررسی اینکه base.low زودتر اتفاق افتاده یا max.high
    for (let i = 0; i < fiveSecondCandles.length; i++) {
        const candle = fiveSecondCandles[i];

        // max.high قبل از base.low
        if (candle.high >= max.high) {
            result.breakMax = false;
            return result;
        }

        // base.low قبل از max.high
        if (candle.low <= base.low) {
            // از اینجا به بعد max حتماً بعد از base اتفاق می‌افتد
            result.breakMax = true;

            const nextCandles = fiveSecondCandles.slice(i + 1);

            if (!nextCandles.length) {
                return result;
            }

            // پیدا کردن کمترین low به عنوان min
            const min = nextCandles.reduce((lowest, current) => {
                return current.low < lowest.low
                    ? current
                    : lowest;
            });

            // مرحله دوم:
            // بررسی اینکه min زودتر اتفاق افتاده یا max.high
            for (const nextCandle of nextCandles) {

                // min بعد از base و قبل از max
                if (nextCandle.low <= min.low) {
                    result.breakMin = true;
                    return result;
                }

                // max بعد از base و قبل از min
                if (nextCandle.high >= max.high) {
                    result.breakMin = false;
                    return result;
                }
            }

            return result;
        }
    }

    return result;
}