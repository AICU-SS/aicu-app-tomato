#include "DHT11.h"

// 数据缓存
static uint8_t humidity = 0;
static int8_t temperature = 0;
static uint32_t lastReadTime = 0;

/*********************************************************************
 * @fn      DHT11_Init
 */
void DHT11_Init(void)
{
    CLR_BIT(DHT11_DIR, DHT11_PIN);  // 输入
    humidity = 0;
    temperature = 25;
}

/*********************************************************************
 * @fn      DHT11_ReadByte
 *
 * @brief   读取一个字节
 */
static uint8_t DHT11_ReadByte(void)
{
    uint8_t i, dat = 0;
    
    for(i = 0; i < 8; i++)
    {
        dat <<= 1;
        
        // 等待低电平结束
        while(!GET_BIT(DHT11_PORT, DHT11_PIN));
        
        // 延时30us
        halDelayMs(1);
        
        // 判断是0还是1 (高电平持续时间)
        if(GET_BIT(DHT11_PORT, DHT11_PIN))
        {
            dat |= 0x01;
        }
        
        // 等待高电平结束
        while(GET_BIT(DHT11_PORT, DHT11_PIN));
    }
    
    return dat;
}

/*********************************************************************
 * @fn      DHT11_Read
 *
 * @brief   读取温湿度数据
 *
 * @return  0=成功, 1=失败
 */
uint8_t DHT11_Read(void)
{
    uint8_t buf[5];
    uint8_t i;
    uint8_t EA_SAVE = EA;
    
    // 读取间隔限制 (至少2秒)
    if(lastReadTime < 200)
        return 1;
    lastReadTime = 0;
    
    EA = 0;
    
    // 主机拉低18ms
    SET_BIT(DHT11_DIR, DHT11_PIN);
    CLR_BIT(DHT11_PORT, DHT11_PIN);
    halDelayMs(20);
    
    // 主机释放总线
    SET_BIT(DHT11_PORT, DHT11_PIN);
    CLR_BIT(DHT11_DIR, DHT11_PIN);
    halDelayMs(1);
    
    // 等待DHT11响应 (低电平80us)
    if(GET_BIT(DHT11_PORT, DHT11_PIN))
    {
        EA = EA_SAVE;
        return 1;
    }
    while(!GET_BIT(DHT11_PORT, DHT11_PIN));
    
    // 等待高电平80us
    while(GET_BIT(DHT11_PORT, DHT11_PIN));
    
    // 读取40位数据
    for(i = 0; i < 5; i++)
    {
        buf[i] = DHT11_ReadByte();
    }
    
    EA = EA_SAVE;
    
    // 校验
    if(buf[0] + buf[1] + buf[2] + buf[3] == buf[4])
    {
        humidity = buf[0];
        temperature = buf[2];
        return 0;
    }
    
    return 1;
}

/*********************************************************************
 * @fn      DHT11_GetTemperature
 */
int8_t DHT11_GetTemperature(void)
{
    DHT11_Read();
    return temperature;
}

/*********************************************************************
 * @fn      DHT11_GetHumidity
 */
uint8_t DHT11_GetHumidity(void)
{
    DHT11_Read();
    return humidity;
}