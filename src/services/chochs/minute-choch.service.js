import MinuteCandle from "@/models/minute-candle.model";
import MinuteChoch from "@/models/minute-choch.model";
import TempMinuteChoch from "@/models/temp-minute-choch.model";
import fetchFiveSecondCandles from "@/services/chochs/fetch-five-second-candles";


//=======================================================================//
//                          DETECT MINUTE CHOCH                          //
//=======================================================================//

export async function detectMinuteChoch(fromIndex = 0) {

    const {primary, secondary} = await getOrCreateTempChoch();


    const candles = await MinuteCandle
        .find({
            index: {$gt: fromIndex},
        })
        .sort({index: 1})
        .lean();


    for (const candle of candles) {

        await chockDetector(candle, primary, secondary);

    }


    return candles;

}


//=======================================================================//
//                           CHOCH DETECTOR                              //
//=======================================================================//

export async function chockDetector(candle, primary, secondary) {

    if (!primary || !secondary) {
        throw new Error("Primary or Secondary CHOCH data not found.");
    }


    if (candle.index < 1) {
        return null;
    }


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


    //===================================================================//
    //                  BEARISH -> WAITING BREAK                         //
    //===================================================================//

    if (primary.type === "bearish" && primary.base !== null && primary.break === null) {

        //----------------------------------------------------------------//
        //                         Find Break                             //
        //----------------------------------------------------------------//

        if (candle.high > primary.base.high) {

            primary.break = candle;

            await primary.save();

        } else {

            //----------------------------------------------------------------//
            //                  Find Special Bearish CHOCH                    //
            //----------------------------------------------------------------//

            const choch = await createBearishSpecialChoch(candle, primary);


            if (choch) {
                return choch;
            }

        }


        //----------------------------------------------------------------//
        //                         Find Primary Min                       //
        //----------------------------------------------------------------//

        if (primary.break !== null) {

            const minLowCandle = await findMinCandle(primary.base.index, primary.break.index);


            if (minLowCandle) {

                if (minLowCandle.low < primary.base.low) {

                    if (minLowCandle.low > primary.break.low) {

                        const breakMin = await getBearishMinBreak(
                            primary.base,
                            minLowCandle,
                            primary.break.time
                        );

                        if (breakMin){

                            primary.min = primary.break;
                            primary.breakMin = true;

                        } else {

                            primary.min = minLowCandle;
                            primary.bearishCh = primary.break;

                        }

                    } else {

                        primary.min = minLowCandle;

                    }

                } else {

                    primary.base = null;
                    primary.break = null;

                }

            }

            if (primary.bearishCh !== null ) {


                const choch = await createChochFromPrimary(primary);


                await resetChoch(primary, "bullish");


                await resetChoch(secondary, "");


                return choch;

            }

        }

    }


    //===================================================================//
    //              BEARISH -> SECONDARY / FIND CHOCH                   //
    //===================================================================//

    if (primary.type === "bearish" && primary.base !== null && primary.break !== null && primary.min !== null && primary.bearishCh === null) {

        //----------------------------------------------------------------//
        //                     Find Secondary Base                        //
        //----------------------------------------------------------------//

        if (secondary.base === null && primary.break.index < candle.index) {

            const previousCandle = await MinuteCandle.findOne({
                index: candle.index - 1,
            });


            if (previousCandle?.high >= candle.high) {

                secondary.base = previousCandle;
                secondary.type = "bearish";

            }

        }


        //----------------------------------------------------------------//
        //                     Find Secondary Break                       //
        //----------------------------------------------------------------//

        if (secondary.base !== null) {

            if (candle.high > secondary.base.high) {
                secondary.break = candle;
            }


            //----------------------------------------------------------------//
            //                     Find Secondary Min                      //
            //----------------------------------------------------------------//

            if (secondary.break !== null) {

                const minLowCandle = await findMinCandle(secondary.base.index, secondary.break.index);


                if (minLowCandle) {

                    if (minLowCandle.low < secondary.base.low) {

                        if (minLowCandle.low > secondary.break.low) {

                            const breakMin = await getBearishMinBreak(
                                secondary.base,
                                minLowCandle,
                                secondary.break.time
                            );

                            if (breakMin){

                                secondary.min = secondary.break;
                                secondary.breakMin = true;

                            } else {

                                secondary.min = minLowCandle;
                                secondary.bearishCh = secondary.break;

                            }

                        } else {

                            secondary.min = minLowCandle;

                        }

                    } else {

                        secondary.base = null;
                        secondary.break = null;

                    }

                }


                //----------------------------------------------------------------//
                //                 Move Secondary To Primary                  //
                //----------------------------------------------------------------//

                if (secondary.min !== null) {

                    await resetChoch(primary, "bearish");

                    primary.base = secondary.base;
                    primary.break = secondary.break;
                    primary.min = secondary.min;
                    primary.breakMin = secondary.breakMin

                    await resetChoch(secondary, "bearish");

                }

                if (secondary.bearishCh !== null ) {


                    const choch = await createChochFromPrimary(secondary);


                    await resetChoch(primary, "bullish");


                    await resetChoch(secondary, "");


                    return choch;

                }

            }

        }


        //----------------------------------------------------------------//
        //                         Find Bearish CH                        //
        //----------------------------------------------------------------//

        if (primary.min !== null && primary.bearishCh === null && primary.min.low > candle.low) {

            primary.bearishCh = candle;


            primary.max = await findMaxCandle(primary.break.index, candle.index, true);


            const choch = await createChochFromPrimary(primary);


            await resetChoch(primary, "bullish");


            await resetChoch(secondary, "");


            return choch;

        }

    }


    //===================================================================//
    //                   BULLISH -> WAITING BASE                         //
    //===================================================================//

    if (primary.type === "bullish" && primary.base === null) {

        //----------------------------------------------------------------//
        //                         Find Primary Base                      //
        //----------------------------------------------------------------//

        const previousCandle = await MinuteCandle.findOne({
            index: candle.index - 1,
        });


        if (previousCandle?.low <= candle.low) {
            primary.base = previousCandle;
        }


        //----------------------------------------------------------------//
        //                  Find Special Bullish CHOCH                    //
        //----------------------------------------------------------------//

        const choch = await createBullishSpecialChoch(candle, primary);


        if (choch) {
            return choch;
        }

    }


    //===================================================================//
    //                   BULLISH -> WAITING BREAK                        //
    //===================================================================//

    if (primary.type === "bullish" && primary.base !== null && primary.break === null) {

        //----------------------------------------------------------------//
        //                         Find Primary Break                     //
        //----------------------------------------------------------------//

        if (candle.low < primary.base.low) {

            primary.break = candle;

        } else {

            //----------------------------------------------------------------//
            //                  Find Special Bullish CHOCH                   //
            //----------------------------------------------------------------//

            const choch = await createBullishSpecialChoch(candle, primary);


            if (choch) {
                return choch;
            }

        }


        //----------------------------------------------------------------//
        //                         Find Primary Max                       //
        //----------------------------------------------------------------//

        if (primary.break !== null) {

            const maxHighCandle = await findMaxCandle(primary.base.index, primary.break.index);

            if (maxHighCandle) {

                if (maxHighCandle.high > primary.base.high) {

                    const breakMax = await getBullishMaxBreak(
                        primary.base,
                        maxHighCandle,
                        primary.break.time
                    );

                    if (breakMax){

                        primary.min = primary.break;
                        primary.breakMax = true;

                    } else {

                        primary.max = maxHighCandle;
                        primary.bullishCh = primary.break;

                    }

                } else {

                    primary.base = null;
                    primary.break = null;

                }

            }

            if (primary.bearishCh !== null ) {


                const choch = await createChochFromPrimary(primary);


                await resetChoch(primary, "bearish");


                await resetChoch(secondary, "");


                return choch;

            }

        }

    }

    //-----------------------------------------------------------------------//
    //              BULLISH -> SECONDARY / FIND CHOCH                       //
    //-----------------------------------------------------------------------//

    if (primary.type === "bullish" && primary.base !== null && primary.break !== null && primary.max !== null && primary.bullishCh === null) {

        //-------------------------------------------------------------------//
        //                     Find Secondary Base                           //
        //-------------------------------------------------------------------//

        if (secondary.base === null && primary.break.index < candle.index) {

            const previousCandle = await MinuteCandle.findOne({
                index: candle.index - 1,
            });


            if (previousCandle?.low <= candle.low) {

                secondary.base = previousCandle;
                secondary.type = "bullish";

            }

        }


        //-------------------------------------------------------------------//
        //                    Find Secondary Break                           //
        //-------------------------------------------------------------------//

        if (secondary.base !== null) {

            if (candle.low < secondary.base.low) {

                secondary.break = candle;

            }


            //----------------------------------------------------------------//
            //                    Find Secondary Max                          //
            //----------------------------------------------------------------//

            if (secondary.break !== null) {

                const maxHighCandle = await findMaxCandle(
                    secondary.base.index,
                    secondary.break.index
                );

                if (maxHighCandle) {

                    if (maxHighCandle.high > secondary.base.high) {

                        if (maxHighCandle.high < secondary.break.high) {

                            const breakMax = await getBullishMaxBreak(
                                secondary.base,
                                maxHighCandle,
                                secondary.break.time
                            );

                            if (breakMax) {

                                secondary.max = secondary.break;
                                secondary.breakMax = true;

                            } else {

                                secondary.max = maxHighCandle;
                                secondary.bullishCh = secondary.break;

                            }

                        } else {

                            secondary.max = maxHighCandle;

                        }

                    } else {

                        secondary.base = null;
                        secondary.break = null;

                    }

                }


                //----------------------------------------------------------------//
                //                  Replace Secondary In Primary                //
                //----------------------------------------------------------------//

                if (secondary.max !== null) {

                    await resetChoch(primary, "bullish");


                    primary.base = secondary.base;
                    primary.break = secondary.break;
                    primary.max = secondary.max;
                    primary.breakMax = secondary.breakMax;


                    await resetChoch(secondary, "bullish");

                }

                if (secondary.bullishCh !== null ) {


                    const choch = await createChochFromPrimary(secondary);


                    await resetChoch(primary, "bullish");


                    await resetChoch(secondary, "");


                    return choch;

                }


            }

            //----------------------------------------------------------------//
            //                         Find bullish CH                        //
            //----------------------------------------------------------------//

            if (primary.max !== null && primary.bullishCh === null && primary.max.high < candle.high) {

                primary.bullishCh = candle;


                primary.min = await findMinCandle(primary.break.index, candle.index);


                const choch = await createChochFromPrimary(primary);


                await resetChoch(primary, "bearish");


                await resetChoch(secondary, "");


                return choch;

            }

        }

    }


    return null;
}


//=======================================================================//
//                           FIND MIN CANDLE                             //
//=======================================================================//

async function findMinCandle(fromIndex, toIndex) {

    const candles = await MinuteCandle
        .find({
            index: {
                $gt: fromIndex, $lt: toIndex,
            },
        })
        .sort({index: 1})
        .lean();


    let minCandle = null;


    for (const currentCandle of candles) {

        if (!minCandle || currentCandle.low < minCandle.low) {
            minCandle = currentCandle;
        }

    }


    return minCandle;
}


//=======================================================================//
//                           FIND MAX CANDLE                             //
//=======================================================================//

async function findMaxCandle(fromIndex, toIndex) {

    const candles = await MinuteCandle
        .find({
            index: {
                $gt: fromIndex, $lt: toIndex,
            },
        })
        .sort({index: 1})
        .lean();


    let maxCandle = null;


    for (const currentCandle of candles) {

        if (!maxCandle || currentCandle.high > maxCandle.high) {
            maxCandle = currentCandle;
        }

    }


    return maxCandle;
}


//=======================================================================//
//                     CREATE BEARISH SPECIAL CHOCH                     //
//=======================================================================//

async function createBearishSpecialChoch(candle, primary) {

    const lastChoch = await MinuteChoch
        .findOne()
        .sort({index: -1});


    if (!lastChoch?.min || !lastChoch?.bullishCh) {
        return null;
    }


    if (lastChoch.min.low <= candle.low) {
        return null;
    }


    const maxHighCandle = await findMaxCandle(lastChoch.bullishCh.index, candle.index, true);


    if (!maxHighCandle) {
        return null;
    }


    primary.base = null;
    primary.bullishCh = lastChoch.bullishCh;
    primary.bearishCh = candle;
    primary.max = maxHighCandle;


    const choch = await createChochFromPrimary(primary);


    await resetChoch(primary, "bullish");


    return choch;
}


//=======================================================================//
//                     CREATE BULLISH SPECIAL CHOCH                     //
//=======================================================================//

async function createBullishSpecialChoch(candle, primary) {

    const lastChoch = await MinuteChoch
        .findOne()
        .sort({index: -1});


    if (!lastChoch?.max || !lastChoch?.bearishCh) {
        return null;
    }


    if (lastChoch.max.high >= candle.high) {
        return null;
    }


    const minLowCandle = await findMinCandle(lastChoch.bearishCh.index, candle.index);


    if (!minLowCandle) {
        return null;
    }


    primary.base = null;
    primary.bearishCh = lastChoch.bearishCh;
    primary.bullishCh = candle;
    primary.min = minLowCandle;


    const choch = await createChochFromPrimary(primary);


    await resetChoch(primary, "bearish");


    return choch;
}


//=======================================================================//
//                     CREATE CHOCH FROM PRIMARY                         //
//=======================================================================//

async function createChochFromPrimary(primary) {

    const index = primary.type === "bearish"
        ? (primary.bearishCh?.index ?? primary.bullishCh?.index)
        : (primary.bullishCh?.index ?? primary.bearishCh?.index);

    const chochData = {

        index,

        type: primary.type,

        base: primary.base,

        break: primary.break,

        min: primary.min,

        max: primary.max,

        bullishCh: primary.bullishCh,

        bearishCh: primary.bearishCh,

        breakMin: primary.breakMin,

        breakMax: primary.breakMax,

    };


    return await MinuteChoch.create(chochData);
}


//=======================================================================//
//                              RESET CHOCH                               //
//=======================================================================//

async function resetChoch(doc, type) {

    try {

        doc.type = type;

        doc.base = null;
        doc.break = null;

        doc.min = null;
        doc.max = null;

        doc.bearishCh = null;
        doc.bullishCh = null;

        doc.breakMin = false;
        doc.breakMax = false;


        return await doc.save();

    } catch (error) {

        throw new Error(`Error resetting CHOCH model: ${error.message}`);

    }

}


//=======================================================================//
//                       GET OR CREATE TEMP CHOCH                        //
//=======================================================================//

export async function getOrCreateTempChoch() {

    let primary = await TempMinuteChoch.findOne({
        name: "primary",
    });


    if (!primary) {

        primary = await TempMinuteChoch.create({

            name: "primary",

            type: "bearish",

            base: null, break: null,

            min: null, max: null,

            bullishCh: null, bearishCh: null,

            breakMin: false, breakMax: false,

        });


        console.log("🟩 Primary CHOCH record created.");

    }


    let secondary = await TempMinuteChoch.findOne({
        name: "secondary",
    });


    if (!secondary) {

        secondary = await TempMinuteChoch.create({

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


async function getBearishMinBreak(base, min, time) {

    const beginTime = time - 60;

    const fiveSecondCandles = await fetchFiveSecondCandles({
        countback: 0,
        beginTime,
    });

    for (const candle of fiveSecondCandles) {

        // اول min شکسته شده
        if (candle.low <= min.low) {
            return false;
        }

        // اول base شکسته شده
        if (candle.high >= base.high) {
            return true;
        }
    }

    return false;
}

async function getBullishMaxBreak(base, max, time) {

    const beginTime = time - 60;

    const fiveSecondCandles = await fetchFiveSecondCandles({
        countback: 0,
        beginTime,
    });

    for (const candle of fiveSecondCandles) {

        // اول max شکسته شده
        if (candle.high >= max.high) {
            return false;
        }

        // اول base شکسته شده
        if (candle.low <= base.low) {
            return true;
        }
    }

    return false;
}